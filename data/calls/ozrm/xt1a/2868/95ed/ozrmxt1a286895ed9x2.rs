let r = match rec_begin(&id, &mode, &mime) { Ok(r) => r, Err(e) => return reply_err(&e) };
let mut o = DataObject::new();
o.put_string("file", &r.file);
o.put_string("mode", &r.mode);
o.put_string("mime", &r.mime);
reply_obj(o)
