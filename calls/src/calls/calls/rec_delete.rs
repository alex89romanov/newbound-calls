use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["file"], || {
        let arg_0: String = o.get_string("file");
        rec_delete(arg_0)
    })
}

pub fn rec_delete(file: String) -> DataObject {
match rec_remove(&file) { Ok(()) => reply_ok(Data::DNull), Err(e) => reply_err(&e) }

}
