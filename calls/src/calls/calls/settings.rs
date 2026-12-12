use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        settings()
    })
}

pub fn settings() -> DataObject {
reply_obj(settings_obj())

}
