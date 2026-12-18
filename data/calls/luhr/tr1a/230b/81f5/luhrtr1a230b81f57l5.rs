let mut o = DataObject::new();
o.put_string("version", VERSION);
// This device's name, as its peers see it (a recording names its own tile with it).
o.put_string("name", &my_name());
reply_obj(o)
