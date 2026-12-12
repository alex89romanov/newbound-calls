use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        clear_history()
    })
}

pub fn clear_history() -> DataObject {
edit_history(|rows| rows.clear());
fire_event("calls", "HISTORY", DataObject::new());
reply_ok(Data::DNull)

}
