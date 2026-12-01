// The page polls this during a call: it is how the server knows the page is still there.
match update(&id, |c| { c.seen = time(); }) { Some(c) => reply_obj(call_object(&c, true)), None => reply_err("That call has ended.") }
