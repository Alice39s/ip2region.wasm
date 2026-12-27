use core::mem::size_of;
use zerocopy::byteorder::{
    big_endian::U32 as NetworkWord,
    little_endian::{U16, U32},
};
use zerocopy::{FromBytes, Immutable, IntoBytes, KnownLayout, Unaligned};

#[derive(FromBytes, Immutable, KnownLayout, Unaligned)]
#[repr(C)]
struct Header {
    version: U16,
    cache_type: U16,
    created_at: U32,
    first: U32,
    last: U32,
    // Version 2 leaves these bytes in the reserved part of the header.
    family: U16,
    pointer_width: U16,
}

#[derive(FromBytes, Immutable, IntoBytes, KnownLayout, Unaligned)]
#[repr(C)]
struct Bucket {
    first: U32,
    limit: U32,
}

#[derive(FromBytes, Immutable, KnownLayout, Unaligned)]
#[cfg_attr(test, derive(IntoBytes))]
#[repr(C)]
struct Segment<A> {
    start: A,
    end: A,
    length: U16,
    offset: U32,
}

impl<A> Segment<A> {
    #[inline]
    fn region(&self, bound: usize) -> Result<f64, i32> {
        let len = self.length.get() as usize;
        if len == 0 {
            return Ok(0.0);
        }
        let pos = self.offset.get() as usize;
        if pos < REGIONS || pos > bound || len > bound - pos {
            return Err(INVALID_RECORD);
        }
        // A 32-bit offset and 16-bit byte length fit exactly in one JS number.
        Ok(pos as f64 * 65536.0 + len as f64)
    }
}

// Most IPv6 probes differ in the first one or two network words.
#[derive(Eq, PartialEq, Ord, PartialOrd, FromBytes, Immutable, KnownLayout, Unaligned)]
#[cfg_attr(test, derive(IntoBytes))]
#[repr(transparent)]
struct V6([NetworkWord; 4]);

impl From<[u8; 16]> for V6 {
    #[inline]
    fn from(octets: [u8; 16]) -> Self {
        zerocopy::transmute!(octets)
    }
}

const HEADER: usize = 256;
const REGIONS: usize = HEADER + 65536 * size_of::<Bucket>();
const INVALID_DB: i32 = -1;
const INVALID_RANGE: i32 = -2;
const INVALID_RECORD: i32 = -3;
// 48 KiB of endpoints fit alongside the batch buffers in the module's
// initial two pages. Larger XDBs use a wider stride.
const SAMPLES: usize = 6144;
const V4_PAGE: usize = 256;
const V6_PAGE: usize = 128;
// The smallest record spans 14 bytes. The top three bits of every
// record number are free in a database of at most 2 GiB.
const INDEXED: u32 = 1 << 31;
const SAMPLED: u32 = 1 << 30;
const PIVOT: u32 = 1 << 29;
const COUNT_LIMIT: usize = (PIVOT >> 16) as usize;

trait Address: FromBytes + Immutable + KnownLayout + Unaligned + Ord + Sized {
    const IPV4: bool;
    fn sample_key(&self) -> u64;
    fn covers(record: &Segment<Self>, prefix: u32) -> bool;
}

impl Address for U32 {
    const IPV4: bool = true;

    fn sample_key(&self) -> u64 {
        u64::from(self.get())
    }

    fn covers(record: &Segment<Self>, prefix: u32) -> bool {
        let low = prefix << 16;
        record.start.get() <= low && record.end.get() >= (low | 0xffff)
    }
}

impl Address for V6 {
    const IPV4: bool = false;

    fn sample_key(&self) -> u64 {
        (u64::from(self.0[0].get()) << 32) | u64::from(self.0[1].get())
    }

    fn covers(record: &Segment<Self>, prefix: u32) -> bool {
        let low = prefix << 16;
        let high = low | 0xffff;
        let [a, b, c, d] = record.start.0;
        let [e, f, g, h] = record.end.0;
        (a.get() < low || (a.get() == low && (b | c | d) == 0))
            && (e.get() > high || (e.get() == high && (f & g & h) == u32::MAX))
    }
}

struct Table<'a, A> {
    buckets: &'a [Bucket; 65536],
    records: &'a [Segment<A>],
    start: usize,
    shift: u32,
}

enum Family<'a> {
    V4(Table<'a, U32>),
    V6(Table<'a, V6>),
}

pub struct Index<'a> {
    data: Option<Family<'a>>,
    pages: [u64; SAMPLES],
}

impl<'a> Index<'a> {
    pub const fn new() -> Self {
        Self {
            data: None,
            pages: [0; SAMPLES],
        }
    }

    pub fn open(&mut self, bytes: &'a mut [u8]) -> Result<u16, i32> {
        if bytes.len() < REGIONS {
            return Err(INVALID_DB);
        }
        let (header, _) = Header::ref_from_prefix(bytes).map_err(|_| INVALID_DB)?;
        if header.cache_type != 1 {
            return Err(INVALID_DB);
        }
        let family = match header.version.get() {
            2 => 4,
            3 if header.pointer_width == 4 => header.family.get(),
            _ => return Err(INVALID_DB),
        };
        let stride = match family {
            4 => size_of::<Segment<U32>>(),
            6 => size_of::<Segment<V6>>(),
            _ => return Err(INVALID_DB),
        };
        let start = header.first.get() as usize;
        let last = header.last.get() as usize;
        if start < REGIONS
            || last < start
            || last > bytes.len() - stride
            || !(last - start).is_multiple_of(stride)
        {
            return Err(INVALID_RANGE);
        }
        // The file header names the final segment. Makers use either its address
        // or the address just past it as the upper vector pointer.
        let (front, tail) = bytes.split_at_mut(start);
        let buckets = <[Bucket; 65536]>::mut_from_bytes(&mut front[HEADER..REGIONS])
            .map_err(|_| INVALID_RANGE)?;
        let limit = buckets
            .iter()
            .rev()
            .find(|b| b.limit != 0 || b.first != 0)
            .ok_or(INVALID_RANGE)?
            .limit
            .get() as usize;
        let end = last + stride;
        let adjustment = if limit == end {
            0
        } else if limit == last {
            stride
        } else {
            return Err(INVALID_RANGE);
        };
        let records = &tail[..end - start];
        let data = if family == 4 {
            Family::V4(prepare::<U32, V4_PAGE>(
                buckets,
                records,
                start,
                adjustment,
                &mut self.pages,
            )?)
        } else {
            Family::V6(prepare::<V6, V6_PAGE>(
                buckets,
                records,
                start,
                adjustment,
                &mut self.pages,
            )?)
        };
        self.data = Some(data);
        Ok(family)
    }

    #[inline]
    pub fn family(&self) -> u16 {
        match self.data {
            Some(Family::V4(_)) => 4,
            Some(Family::V6(_)) => 6,
            None => 0,
        }
    }

    #[inline]
    pub fn v4(&self, ip: u32) -> Result<f64, i32> {
        let Some(Family::V4(table)) = &self.data else {
            return Err(super::WRONG_FAMILY);
        };
        table.lookup(&self.pages, (ip >> 16) as u16, U32::new(ip))
    }

    #[inline]
    pub fn v6(&self, ip: [u8; 16]) -> Result<f64, i32> {
        let Some(Family::V6(table)) = &self.data else {
            return Err(super::WRONG_FAMILY);
        };
        table.lookup(
            &self.pages,
            u16::from_be_bytes([ip[0], ip[1]]),
            V6::from(ip),
        )
    }
}

impl<A: Address> Table<'_, A> {
    #[inline]
    fn lookup(&self, samples: &[u64], prefix: u16, ip: A) -> Result<f64, i32> {
        let bucket = &self.buckets[prefix as usize];
        let mut first = bucket.first.get() as usize;
        let bound = bucket.limit.get();
        if bound & INDEXED == 0 {
            return Ok(first as f64 * 65536.0 + bound as f64);
        }
        let mut limit = (bound & !(INDEXED | SAMPLED | PIVOT)) as usize;
        if A::IPV4 && bound & PIVOT != 0 {
            let count = limit >> 16;
            let mid = count.div_ceil(2);
            let right = (ip.sample_key() as u16) > bound as u16;
            limit = first + if right { count } else { mid };
            first += if right { mid } else { 0 };
        } else if bound & SAMPLED != 0 {
            let begin = first >> self.shift;
            let pages = &samples[begin..limit >> self.shift];
            let target = ip.sample_key();
            let at = pages.partition_point(|&k| k < target);
            let page = (begin + at) << self.shift;
            first = first.max(page);
            // An equal high word may span several pages of IPv6 records.
            if pages.get(at).is_some_and(|&k| k > target) {
                limit = page + (1 << self.shift);
            }
        }
        let records = &self.records[first..limit];
        let at = records.partition_point(|record| record.end < ip);
        let Some(record) = records.get(at) else {
            return Ok(0.0);
        };
        if ip < record.start {
            return Ok(0.0);
        }
        record.region(self.start)
    }
}

struct Layout {
    base: usize,
    end_base: usize,
    length: usize,
    page_bytes: usize,
}

impl Layout {
    // One row per leading address byte. Repeated calls let a tiered Wasm
    // runtime optimize the loop before the remaining rows are prepared.
    #[inline(never)]
    fn row<A: Address>(
        &self,
        high: u32,
        buckets: &mut [Bucket; 256],
        records: &[Segment<A>],
    ) -> Result<bool, i32> {
        let mut sampled = false;
        for (low, bucket) in buckets.iter_mut().enumerate() {
            sampled |= self.normalize(bucket, high | low as u32, records)?;
        }
        Ok(sampled)
    }

    // A segment spanning a whole /16 can store its region in the vector itself.
    #[inline]
    fn normalize<A: Address>(
        &self,
        bucket: &mut Bucket,
        prefix: u32,
        records: &[Segment<A>],
    ) -> Result<bool, i32> {
        let first = bucket.first.get() as usize;
        let limit = bucket.limit.get() as usize;
        if first | limit == 0 {
            return Ok(false);
        }
        // Positions precede the index only if subtraction underflows.
        // Such a distance exceeds every valid slice length.
        let start = first.wrapping_sub(self.base);
        let stop = limit.wrapping_sub(self.end_base);
        let stride = size_of::<Segment<A>>();
        if start >= stop || stop > self.length || !start.is_multiple_of(stride) {
            return Err(INVALID_RANGE);
        }
        let begin = start / stride;
        let bytes = stop - start;
        if bytes == stride {
            let r = &records[begin];
            if A::covers(r, prefix) {
                r.region(self.base)?;
                let len = r.length.get();
                bucket.first.set(if len == 0 { 0 } else { r.offset.get() });
                bucket.limit.set(u32::from(len));
                return Ok(false);
            }
        } else if !stop.is_multiple_of(stride) {
            return Err(INVALID_RANGE);
        }
        let end = stop / stride;
        let sample = bytes > self.page_bytes;
        // For short IPv4 ranges the count and the median record's low
        // 16 bits fit in the vector. This saves the first random read.
        if A::IPV4 && !sample && (4..COUNT_LIMIT).contains(&(end - begin)) {
            let count = end - begin;
            let pivot = records[begin + (count - 1) / 2].end.sample_key() as u32;
            if pivot >> 16 == prefix {
                bucket.first.set(begin as u32);
                bucket
                    .limit
                    .set(INDEXED | PIVOT | (count as u32) << 16 | (pivot & 65535));
                return Ok(false);
            }
        }
        let flags = if sample { INDEXED | SAMPLED } else { INDEXED };
        bucket.first.set(begin as u32);
        bucket.limit.set(flags | end as u32);
        Ok(sample)
    }
}

#[inline(always)]
fn prepare<'a, A: Address, const WIDTH: usize>(
    buckets: &'a mut [Bucket; 65536],
    bytes: &'a [u8],
    base: usize,
    adjustment: usize,
    pages: &mut [u64],
) -> Result<Table<'a, A>, i32> {
    let records = <[Segment<A>]>::ref_from_bytes(bytes).map_err(|_| INVALID_RANGE)?;
    let width = records
        .len()
        .div_ceil(pages.len())
        .max(WIDTH)
        .next_power_of_two();
    let layout = Layout {
        base,
        end_base: base - adjustment,
        length: bytes.len(),
        page_bytes: width * size_of::<Segment<A>>(),
    };
    let mut sampled = false;
    for (high, row) in buckets.as_chunks_mut::<256>().0.iter_mut().enumerate() {
        sampled |= layout.row((high as u32) << 8, row, records)?;
    }
    if sampled {
        // Keep page endpoints in one contiguous native-endian array.
        for (slot, page) in pages.iter_mut().zip(records.chunks_exact(width)) {
            *slot = page[width - 1].end.sample_key();
        }
    }
    Ok(Table {
        buckets,
        records,
        start: base,
        shift: width.trailing_zeros(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn record_widths() {
        assert_eq!(REGIONS, 524544);
        assert_eq!(size_of::<Segment<U32>>(), 14);
        assert_eq!(size_of::<Segment<V6>>(), 38);
    }

    #[test]
    fn truncated_prefix() {
        for len in [0, 15, HEADER, REGIONS - 1] {
            assert_eq!(Index::new().open(&mut vec![0; len]), Err(INVALID_DB));
        }
    }

    #[test]
    fn numeric_order() {
        assert!(U32::new(255) < U32::new(256));
        for shift in [8, 32, 64, 96, 120] {
            let upper = 1u128 << shift;
            assert!(V6::from((upper - 1).to_be_bytes()) < V6::from(upper.to_be_bytes()));
        }
    }

    #[test]
    fn ipv4_lookup_preserves_both_sides_of_a_pivot() {
        const PREFIX: u16 = 0xffff;
        const LOW: u32 = 0xffff0000;
        let rows: Vec<_> = (0..160)
            .map(|i| Segment {
                start: U32::new(LOW + 4 * i),
                end: U32::new(LOW + 4 * i + 2),
                offset: U32::new(REGIONS as u32 + i),
                length: U16::new(1),
            })
            .collect();
        let mut bytes = vec![0; REGIONS - HEADER];
        let buckets = <[Bucket; 65536]>::mut_from_bytes(&mut bytes).unwrap();
        let base = REGIONS + rows.len();
        let stride = size_of::<Segment<U32>>();
        for count in [1, 2, 3, 4, 5, 6, 17, 63, 127, 128, 129, 160] {
            let bucket = &mut buckets[PREFIX as usize];
            bucket.first.set(base as u32);
            bucket.limit.set((base + count * stride) as u32);
            let mut pages = [0; 2];
            let table = prepare::<U32, 128>(buckets, rows.as_bytes(), base, 0, &mut pages).unwrap();
            for i in 0..rows.len() * 4 {
                let expected = if i / 4 < count && i % 4 != 3 {
                    (REGIONS + i / 4) as f64 * 65536.0 + 1.0
                } else {
                    0.0
                };
                assert_eq!(
                    table.lookup(&pages, PREFIX, U32::new(LOW + i as u32)),
                    Ok(expected)
                );
            }
        }
    }

    #[test]
    fn ipv6_page_boundaries_preserve_gaps_and_equal_high_words() {
        const WIDTH: usize = 4;
        const PREFIX: u16 = 0x2001;
        let address = |i: usize, delta: u128| {
            let subnet = (u128::from(PREFIX) << 112) | (((i / 10) as u128) << 64);
            V6::from((subnet + (i as u128) * 8 + delta).to_be_bytes())
        };
        let rows: Vec<_> = (0..27)
            .map(|i| Segment {
                start: address(i, 0),
                end: address(i, 3),
                offset: U32::new((REGIONS + i) as u32),
                length: U16::new(1),
            })
            .collect();
        let mut bytes = vec![0; REGIONS - HEADER];
        let buckets = <[Bucket; 65536]>::mut_from_bytes(&mut bytes).unwrap();
        let base = REGIONS + rows.len();
        let stride = size_of::<Segment<V6>>();
        for (capacity, expected_width) in [(8, 4), (5, 8), (2, 16), (1, 32)] {
            for first in 0..WIDTH {
                for end in 24..=rows.len() {
                    for adjustment in [0, stride] {
                        let bucket = &mut buckets[PREFIX as usize];
                        bucket.first.set((base + first * stride) as u32);
                        bucket.limit.set((base + end * stride - adjustment) as u32);
                        let mut pages = vec![u64::MAX; capacity];
                        let table = prepare::<V6, WIDTH>(
                            buckets,
                            rows.as_bytes(),
                            base,
                            adjustment,
                            &mut pages,
                        )
                        .unwrap();
                        assert_eq!(1usize << table.shift, expected_width);
                        for i in 0..rows.len() {
                            let expected = if (first..end).contains(&i) {
                                (REGIONS + i) as f64 * 65536.0 + 1.0
                            } else {
                                0.0
                            };
                            for delta in [0, 1, 3, 4, 7] {
                                let value = table.lookup(&pages, PREFIX, address(i, delta));
                                assert_eq!(value, Ok(if delta > 3 { 0.0 } else { expected }));
                            }
                        }
                    }
                }
            }
        }
    }
}
