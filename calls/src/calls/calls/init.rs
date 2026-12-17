use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &[], || {
        init()
    })
}

pub fn init() -> String {
start_reaper();
// The ring banner (calls.ring) on every Newbound page: a plugin on the ⌂ home
// control. Added once; if someone removes it in Development, it stays removed.
let marker = root().join("ring_plugin_added");
if !marker.exists() {
  let r = crate::api::dev::code::set_plugin("calls-ring".to_string(), "app".to_string(), "home".to_string(),
    "calls".to_string(), "ring".to_string(), ".nb-home-plugins".to_string(), "calls".to_string(), "".to_string());
  if r.try_get_string("status").unwrap_or_default() == "ok" { let _ = std::fs::write(&marker, "1"); }
}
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
