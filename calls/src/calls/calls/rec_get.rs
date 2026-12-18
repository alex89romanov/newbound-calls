use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["file"], || {
        let arg_0: String = o.get_string("file");
        rec_get(arg_0)
    })
}

pub fn rec_get(file: String) -> DataObject {
if !valid_rec_name(&file) { return reply_err("bad file"); }
let p = rec_dir().join(&file);
if !p.is_file() { return reply_err("no such recording"); }
let mut o = DataObject::new();
o.put_boolean("nn_http", true);
o.put_string("file", &p.to_string_lossy());
o.put_string("mimetype", &rec_mime(&file));
let mut h = DataObject::new();
h.put_string("Content-Disposition", &format!("attachment; filename=\"{}\"", file));
h.put_string("Cache-Control", "no-store");
o.put_object("headers", h);
o

}
