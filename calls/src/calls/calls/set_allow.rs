use ndata::dataobject::DataObject;
use crate::calls::calls::about::*;

pub fn execute(o: DataObject) -> DataObject {
    ::flowlang::rustcmd::guard(&o, &["peer", "allow"], || {
        let arg_0: String = o.get_string("peer");
        let arg_1: bool = o.get_boolean("allow");
        set_allow(arg_0, arg_1)
    })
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
