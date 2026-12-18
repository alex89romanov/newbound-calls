if !valid_peer(&peer) { return reply_err("not a peer id"); }
reply_obj(put_always("rec_always", &peer, on))
