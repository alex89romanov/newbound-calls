let d = device_word();
let mut items = DataArray::new();
if let Some(p) = ffmpeg_path() { items.push_object(ffmpeg_item(&p.display().to_string(), d)); }
let mut o = DataObject::new();
o.put_string("device", d);
o.put_string("term", "software");
o.put_array("before", DataArray::new());
o.put_string("line", "");
o.put_array("items", items);
reply_obj(o)
