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
