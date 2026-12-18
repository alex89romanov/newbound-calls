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
