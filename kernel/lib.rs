#![deny(unsafe_op_in_unsafe_fn)]
#![cfg_attr(target_arch = "wasm32", no_std)]

extern crate alloc;

mod index;
#[cfg(not(target_os = "wasi"))]
mod instance;
#[cfg(target_os = "wasi")]
mod shared;

use alloc::vec::Vec;
use core::net::Ipv4Addr;
#[cfg(test)]
use core::net::Ipv6Addr;
use index::Index;
#[cfg(not(target_os = "wasi"))]
use instance::install;
#[cfg(target_os = "wasi")]
use shared::install;
use spin::Mutex;

const INVALID_IP: i32 = -4;
const WRONG_FAMILY: i32 = -5;
const NOT_OPEN: i32 = -6;
const BATCH: usize = 1024;

// One transfer owns the XDB until the last reference to the memory is dropped.
#[cfg(target_arch = "wasm32")]
#[global_allocator]
static ALLOCATOR: lol_alloc::LeakingPageAllocator = lol_alloc::LeakingPageAllocator;

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo<'_>) -> ! {
    core::arch::wasm32::unreachable()
}

struct Transfer {
    bytes: Option<Vec<u8>>,
    reserved: usize,
}

static TRANSFER: Mutex<Transfer> = Mutex::new(Transfer {
    bytes: None,
    reserved: 0,
});

#[unsafe(no_mangle)]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    let mut transfer = TRANSFER.lock();
    let mut bytes = Vec::new();
    if transfer.reserved != 0 || len == 0 || bytes.try_reserve_exact(len).is_err() {
        return core::ptr::null_mut();
    }
    let ptr = bytes.spare_capacity_mut().as_mut_ptr().cast();
    transfer.bytes = Some(bytes);
    transfer.reserved = len;
    ptr
}

/// Transfer the XDB once, before the host publishes any worker handles.
///
/// # Safety
/// Every byte returned by `reserve` must be initialized. Once transferred,
/// only the index can modify the XDB, and only during initialization.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn initialize() -> i32 {
    let mut transfer = TRANSFER.lock();
    let Some(mut bytes) = transfer.bytes.take() else {
        return NOT_OPEN;
    };
    // SAFETY: reserve established capacity and the host filled all reserved bytes.
    unsafe { bytes.set_len(transfer.reserved) };
    install(bytes.leak())
        .map(i32::from)
        .unwrap_or_else(|code| code)
}

#[inline]
fn ascii(raw: &[u8]) -> Result<&str, i32> {
    if !raw.is_ascii() {
        return Err(INVALID_IP);
    }
    // SAFETY: ASCII bytes are valid UTF-8.
    Ok(unsafe { core::str::from_utf8_unchecked(raw) })
}

// Decode hexadecimal words with const-hex. Keep one zero-filled array for
// both sides of a compressed address. A dotted tail occupies two words.
#[inline(never)]
fn ipv6_octets(raw: &[u8]) -> Result<[u8; 16], i32> {
    let mut words = [[0u8; 2]; 8];
    let mut used = 0;
    let mut gap = None;
    let mut rest = raw;
    if let Some(after) = raw.strip_prefix(b"::") {
        gap = Some(0);
        rest = after;
    }
    while !rest.is_empty() {
        if used == 8 {
            return Err(INVALID_IP);
        }
        let (padded, tail) = match rest {
            [a, b':', tail @ ..] => ([b'0', b'0', b'0', *a], Some(tail)),
            [a, b, b':', tail @ ..] => ([b'0', b'0', *a, *b], Some(tail)),
            [a, b, c, b':', tail @ ..] => ([b'0', *a, *b, *c], Some(tail)),
            [a, b, c, d, b':', tail @ ..] => ([*a, *b, *c, *d], Some(tail)),
            [a, b, c, d] => ([*a, *b, *c, *d], None),
            [a, b, c] => ([b'0', *a, *b, *c], None),
            [a, b] => ([b'0', b'0', *a, *b], None),
            [a] => ([b'0', b'0', b'0', *a], None),
            _ if used <= 6 => {
                let ip: Ipv4Addr = ascii(rest)?.parse().map_err(|_| INVALID_IP)?;
                let [a, b, c, d] = ip.octets();
                words[used] = [a, b];
                words[used + 1] = [c, d];
                used += 2;
                break;
            }
            _ => return Err(INVALID_IP),
        };
        words[used] = const_hex::const_decode_to_array(&padded).map_err(|_| INVALID_IP)?;
        used += 1;
        rest = match tail {
            None => break,
            Some([]) => return Err(INVALID_IP),
            Some([b':', after @ ..]) => {
                if gap.replace(used).is_some() {
                    return Err(INVALID_IP);
                }
                after
            }
            Some(tail) => tail,
        };
    }
    match gap {
        None if used == 8 => {}
        Some(at) if used < 8 => {
            // Move from the end so overlapping runs keep their original values.
            let missing = 8 - used;
            for i in (at..used).rev() {
                words[i + missing] = words[i];
                words[i] = [0; 2];
            }
        }
        _ => return Err(INVALID_IP),
    }
    Ok(zerocopy::transmute!(words))
}

// Both kernels use this layout. A worker owns its input and output buffers
// for the lifetime of its searcher, even when the index is shared.
#[repr(C)]
pub(crate) struct Workspace {
    input: [u8; 48],
    numbers: [u32; BATCH],
    results: [f64; BATCH],
}

#[unsafe(no_mangle)]
pub extern "C" fn capacity() -> usize {
    BATCH
}

impl Workspace {
    #[inline]
    fn text(&self, index: &Index, len: usize) -> Result<f64, i32> {
        let raw = self.input.get(..len).ok_or(INVALID_IP)?;
        if index.family() == 4 {
            let ip: Ipv4Addr = ascii(raw)?.parse().map_err(|_| INVALID_IP)?;
            index.v4(ip.to_bits())
        } else {
            index.v6(ipv6_octets(raw)?)
        }
    }

    #[inline]
    fn v6(&self, index: &Index) -> Result<f64, i32> {
        let octets = self.input.first_chunk::<16>().ok_or(INVALID_IP)?;
        index.v6(*octets)
    }

    fn batch(&mut self, index: &Index, len: usize) -> i32 {
        if index.family() == 0 {
            return NOT_OPEN;
        }
        if index.family() != 4 || len > BATCH {
            return WRONG_FAMILY;
        }
        for (ip, slot) in self.numbers[..len].iter().zip(&mut self.results) {
            match index.v4(*ip) {
                Ok(value) => *slot = value,
                Err(code) => return code,
            }
        }
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check_literal(text: &str) {
        let expected = text
            .parse::<Ipv6Addr>()
            .map(|ip| ip.octets())
            .map_err(|_| INVALID_IP);
        assert_eq!(ipv6_octets(text.as_bytes()), expected, "{text:?}");
    }

    fn check_mutations(text: &str) {
        check_literal(text);
        let mut bytes = text.as_bytes().to_vec();
        for (index, original) in text.bytes().enumerate() {
            for ch in 0..=255 {
                bytes[index] = ch;
                if ch.is_ascii() {
                    check_literal(core::str::from_utf8(&bytes).unwrap());
                } else {
                    assert_eq!(ipv6_octets(&bytes), Err(INVALID_IP));
                }
            }
            bytes[index] = original;
        }
    }

    #[test]
    fn hextet_mutations_match_std() {
        for words in 1..=8 {
            let mut text = "0AbC:".repeat(words);
            if words == 8 {
                text.pop();
            } else {
                text.push(':');
            }
            check_mutations(&text);
        }
        for text in [
            "::",
            "::a",
            "1:23:456:789A::BcdE:f0:12",
            "1::0:1:0:7fff:Fff:0",
            "::FFFF:192.0.2.1",
            "1:2:3:4:5:6:255.255.255.255",
        ] {
            check_mutations(text);
        }
    }

    #[test]
    fn compressed_positions_match_std() {
        let words = ["1", "AB", "0cd", "Ef01", "2", "34", "567", "89aB"];
        for left in 0..=8 {
            for right in 0..=8 {
                let prefix = words[..left].join(":");
                let suffix = words[8 - right..].join(":");
                let address = format!("{prefix}::{suffix}");
                check_literal(&address);
                check_literal(&format!("{address}::"));
                check_literal(&format!("{prefix}:::{suffix}"));
                let sep = if right == 0 { "" } else { ":" };
                for tail in ["127.0.0.1", "255.255.255.255", "1.01.1.1", "0.0.0.256"] {
                    check_literal(&format!("{address}{sep}{tail}"));
                }
            }
        }
    }

    #[test]
    fn all_hextet_widths_match_std() {
        // Four lengths for each of the eight words, with and without
        // the zero-run suffix. Include the last legal seven-word prefix.
        let parts = ["a", "bC", "0Ad", "012F"];
        for widths in 0..=u16::MAX {
            let mut text = String::with_capacity(39);
            for i in 0..8 {
                if i != 0 {
                    text.push(':');
                }
                let part = parts[usize::from((widths >> (i * 2)) & 3)];
                text.push_str(part);
                if i < 7 && (widths >> (2 * (i + 1))) == 0 {
                    check_literal(&format!("{text}::"));
                }
            }
            check_literal(&text);
        }
    }

    #[test]
    fn mixed_and_irregular_forms_match_std() {
        for text in [
            "::",
            "2001:db8::1",
            "2001:0DB8:0000:0:0:0000:0000:0001",
            "::ffff:192.0.2.1",
            "2001:0db8:0000:0000:0000:0000:192.0.2.1",
            "ffff:ffff:ffff:ffff:ffff:ffff:255.255.255.255",
            "0000:0000:0000:0000:0000:0000:0000:0000::",
            ":",
            "0x01:0002::",
            "2001::db8::",
            "fe80::1%eth0",
            "0000:001:02:3:04:005:0006:0007:8",
            "0001:002:03:4:05:006:0007:0008::",
            "abcd:1234:ffff:abcd:0123:ab:0x00:0",
            "ffff:ffff:ffff:ffff:ffff:ffff:ffff:",
            "ffff:ffff:ffff:ffff:ffff:ffff:ffff:::",
            "1:2:3:4:5:6:7:8",
            "1:2:3:4:5:6:192.0.2.42",
            "1:2:3:4:5:6::192.0.2.42",
            "2001:db8::fFfF:192.0.2.42",
            "ffff:ffff:ffff:ffff:ffff:ffff:000.0.0.0",
        ] {
            check_literal(text);
        }
    }
}
