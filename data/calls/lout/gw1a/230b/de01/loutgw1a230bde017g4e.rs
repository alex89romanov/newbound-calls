if key != "save_chat" && key != "ring_sound" { return reply_err("unknown setting"); }
reply_obj(put_setting(&key, flag(&value)))
