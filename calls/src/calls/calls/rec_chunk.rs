use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["file", "seq", "at", "data"], || {
        let arg_0: String = o.get_string("file");
        let arg_1: i64 = o.get_int("seq");
        let arg_2: i64 = o.get_int("at");
        let arg_3: String = o.get_string("data");
        rec_chunk(arg_0, arg_1, arg_2, arg_3)
    })
}

pub fn rec_chunk(file: String, seq: i64, at: i64, data: String) -> DataObject {
match rec_piece(&file, seq, at, &data) { Ok(o) => reply_obj(o), Err(e) => reply_err(&e) }

}
