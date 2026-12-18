use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["id", "mode", "mime"], || {
        let arg_0: String = o.get_string("id");
        let arg_1: String = o.get_string("mode");
        let arg_2: String = o.get_string("mime");
        rec_start(arg_0, arg_1, arg_2)
    })
}

pub fn rec_start(id: String, mode: String, mime: String) -> DataObject {
let r = match rec_begin(&id, &mode, &mime) { Ok(r) => r, Err(e) => return reply_err(&e) };
let mut o = DataObject::new();
o.put_string("file", &r.file);
o.put_string("mode", &r.mode);
o.put_string("mime", &r.mime);
reply_obj(o)

}
