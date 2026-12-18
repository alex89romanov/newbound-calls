use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["file"], || {
        let arg_0: String = o.get_string("file");
        rec_stop(arg_0)
    })
}

pub fn rec_stop(file: String) -> DataObject {
match rec_end(&file, "") {
  Ok(d) => {
    let mut o = DataObject::new();
    o.put_string("file", &d.file);
    o.put_string("mode", &d.mode);
    o.put_string("mime", &d.mime);
    o.put_int("bytes", d.bytes as i64);
    o.put_int("dur", d.dur);
    reply_obj(o)
  }
  Err(e) => reply_err(&e),
}

}
