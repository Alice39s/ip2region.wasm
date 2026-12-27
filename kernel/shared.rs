use super::{Index, NOT_OPEN, Workspace};
use spin::Once;

// The module imports shared memory. Only the producer installs the index.
// Each reader gets one page. The workspace starts at the page address
// passed as `work`. Reserve the upper 48 KiB for the query stack.
const _: () = assert!(core::mem::size_of::<Workspace>() <= 16384);
struct Database {
    index: Index<'static>,
    offset: usize,
    len: usize,
}

static DB: Once<Database> = Once::new();

pub(super) fn install(bytes: &'static mut [u8]) -> Result<u16, i32> {
    DB.try_call_once(|| {
        let offset = bytes.as_ptr() as usize;
        let len = bytes.len();
        let mut index = Index::new();
        index.open(bytes)?;
        Ok(Database { index, offset, len })
    })
    .map(|db| db.index.family())
}

#[unsafe(no_mangle)]
pub extern "C" fn locate(family: u32, len: usize) -> usize {
    DB.get()
        .filter(|db| u32::from(db.index.family()) == family && db.len == len)
        .map_or(0, |db| db.offset)
}

#[inline]
fn query(f: impl FnOnce(&Index) -> Result<f64, i32>) -> f64 {
    DB.get()
        .ok_or(NOT_OPEN)
        .and_then(|db| f(&db.index))
        .unwrap_or_else(f64::from)
}

#[unsafe(no_mangle)]
pub extern "C" fn search_text(work: &Workspace, len: usize) -> f64 {
    query(|index| work.text(index, len))
}

#[unsafe(no_mangle)]
pub extern "C" fn search_v4(ip: u32) -> f64 {
    query(|index| index.v4(ip))
}

#[unsafe(no_mangle)]
pub extern "C" fn search_v6(work: &Workspace) -> f64 {
    query(|index| work.v6(index))
}

#[unsafe(no_mangle)]
pub extern "C" fn numbers(work: &mut Workspace) -> *mut u32 {
    work.numbers.as_mut_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn results(work: &Workspace) -> *const f64 {
    work.results.as_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn batch_v4(work: &mut Workspace, len: usize) -> i32 {
    let Some(db) = DB.get() else {
        return NOT_OPEN;
    };
    work.batch(&db.index, len)
}
