use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        clear_history()
    })
}

pub fn clear_history() -> DataObject {
// A call with a recording stays until its recording is deleted: clearing the
// list never deletes a saved file, and the row is how you reach it.
edit_history(|rows| rows.retain(|r| r.try_get_array("recordings").map(|a| a.len() > 0).unwrap_or(false)));
fire_event("calls", "HISTORY", DataObject::new());
reply_ok(Data::DNull)

}
