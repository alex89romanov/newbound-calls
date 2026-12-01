use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    use std::panic;
    for p in ["peer", "allow"] {
        if !o.has(p) {
            let mut e = DataObject::new();
            e.put_string("status", "err");
            e.put_string("msg", &format!("missing required parameter: {}", p));
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", e);
            return result_obj;
        }
    }
    let ax = panic::catch_unwind(panic::AssertUnwindSafe(|| {
        let arg_0: String = o.get_string("peer");
        let arg_1: bool = o.get_boolean("allow");
        set_allow(arg_0, arg_1)
    }));
    match ax {
        Ok(ax) => {
            let mut result_obj = DataObject::new();
    result_obj.put_object("a", ax);
            result_obj
        }
        Err(err) => {
            let mut err_obj = DataObject::new();
            err_obj.put_string("status", "err");

            let msg = if let Some(s) = err.downcast_ref::<&str>() {
                s.to_string()
            } else if let Some(s) = err.downcast_ref::<String>() {
                s.clone()
            } else {
                "Unknown panic occurred".to_string()
            };

            err_obj.put_string("msg", &msg);
            // Wrapped in the same `a` envelope a successful return uses.
            // Unwrapped, callers that unpack the envelope (newbound's
            // format_result, for one) report an opaque 500 — "Not an object:
            // DString(\"err\")" — instead of this message.
            let mut result_obj = DataObject::new();
            result_obj.put_object("a", err_obj);
            result_obj
        }
    }
}

pub fn set_allow(peer: String, allow: bool) -> DataObject {
if !valid_peer(&peer) { return reply_err("not a peer id"); }
let users = crate::api::security::security::users();
if !users.has(&peer) { return reply_err("No such peer"); }
let u = users.get_object(&peer);
let mut groups: Vec<String> = peer_groups(&peer).into_iter().filter(|g| g != "calls").collect();
if allow { groups.push("calls".to_string()); }
let mut a = DataArray::new();
for g in groups.iter() { a.push_string(g); }
let dn = u.try_get_string("displayname").ok().filter(|s| !s.is_empty())
  .or(u.try_get_string("name").ok()).unwrap_or(peer.clone());
let pw = u.try_get_string("password").unwrap_or_default();
crate::api::security::security::setuser(peer.clone(), dn, pw, a, Data::DNull, Data::DNull, Data::DNull);
let admin = groups.iter().any(|g| g == "admin");
let mut o = DataObject::new();
o.put_boolean("allow", admin || allow);
o.put_boolean("admin", admin);
reply_obj(o)

}
