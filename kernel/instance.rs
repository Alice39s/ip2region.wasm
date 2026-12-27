use super::{BATCH, Index, NOT_OPEN, Workspace};
use spin::Mutex;

struct Database {
    index: Index<'static>,
    workspace: Workspace,
}

static DB: Mutex<Database> = Mutex::new(Database {
    index: Index::new(),
    workspace: Workspace {
        input: [0; 48],
        numbers: [0; BATCH],
        results: [0.0; BATCH],
    },
});

#[inline]
fn with_db<T>(op: impl FnOnce(&mut Database) -> T) -> T {
    // Memory is private to the instance and exports never call back into JS.
    op(&mut DB.try_lock().expect("reentrant kernel call"))
}

pub(super) fn install(bytes: &'static mut [u8]) -> Result<u16, i32> {
    with_db(|db| db.index.open(bytes))
}

#[unsafe(no_mangle)]
pub extern "C" fn input() -> *mut u8 {
    with_db(|db| db.workspace.input.as_mut_ptr())
}

#[inline]
fn query(f: impl FnOnce(&Index, &Workspace) -> Result<f64, i32>) -> f64 {
    with_db(|db| {
        if db.index.family() == 0 {
            return f64::from(NOT_OPEN);
        }
        f(&db.index, &db.workspace).unwrap_or_else(f64::from)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn search_text(len: usize) -> f64 {
    query(|index, work| work.text(index, len))
}

#[unsafe(no_mangle)]
pub extern "C" fn search_v4(ip: u32) -> f64 {
    query(|index, _| index.v4(ip))
}

#[unsafe(no_mangle)]
pub extern "C" fn search_v6() -> f64 {
    query(|index, work| work.v6(index))
}

#[unsafe(no_mangle)]
pub extern "C" fn numbers() -> *mut u32 {
    with_db(|db| db.workspace.numbers.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn results() -> *const f64 {
    with_db(|db| db.workspace.results.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn batch_v4(len: usize) -> i32 {
    with_db(|db| db.workspace.batch(&db.index, len))
}
