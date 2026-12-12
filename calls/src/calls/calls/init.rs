use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        init()
    })
}

pub fn init() -> String {
start_reaper();
let store = DataStore::new();
let mut d = if store.exists("runtime", "controls_available") { store.get_data("runtime", "controls_available").get_object("data") } else { DataObject::new() };
if !d.has("calls:tile") {
  d.put_object("calls:tile", DataObject::from_string("{\"title\":\"Call\",\"type\":\"calls:tile\",\"big\":false,\"position\":\"inline\",\"groups\":[\"admin\"]}"));
  let mut rec = DataObject::new();
  rec.put_string("id", "controls_available");
  rec.put_object("data", d);
  rec.put_string("username", "system");
  rec.put_int("time", time());
  rec.put_array("readers", DataArray::new());
  rec.put_array("writers", DataArray::new());
  store.set_data("runtime", "controls_available", rec);
}
"OK".to_string()

}
