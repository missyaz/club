PRAGMA foreign_keys = ON;
CREATE TABLE event (
 no INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, category TEXT NOT NULL,
 tag TEXT NOT NULL, title TEXT NOT NULL, rounds TEXT NOT NULL,
 cooldown INTEGER CHECK(cooldown BETWEEN 1 AND 12),
 priority INTEGER, weight INTEGER CHECK(weight BETWEEN 0 AND 100),
 handler TEXT CHECK(handler IN ('legacy','person','club','injury','youth','loan','former','follow'))
) STRICT;
-- 缺少受众行的旧事件继续通用，原 event 十列及已有 INSERT 都保持不变。
CREATE TABLE event_audience (
 no INTEGER PRIMARY KEY REFERENCES event,
 club_tags TEXT NOT NULL, league_tags TEXT NOT NULL, archetype_tags TEXT NOT NULL,
 subject TEXT NOT NULL
) STRICT;
CREATE TABLE event_text (
 no INTEGER REFERENCES event, variant INTEGER, body TEXT NOT NULL,
 PRIMARY KEY(no,variant)
) STRICT;
CREATE TABLE event_option (
 no INTEGER REFERENCES event, idx INTEGER, label TEXT, hint TEXT,
 PRIMARY KEY(no,idx)
) STRICT;
CREATE TABLE event_effect (
 no INTEGER, idx INTEGER, stat TEXT CHECK(stat IN ('现金','财务','关系','战力','信任','氛围')),
 delta INTEGER CHECK(abs(delta)<=15 AND (stat!='战力' OR abs(delta)<=5)),
 PRIMARY KEY(no,idx,stat), FOREIGN KEY(no,idx) REFERENCES event_option
) STRICT;
CREATE TABLE event_edge (
 no INTEGER, idx INTEGER, target INTEGER UNIQUE REFERENCES event,
 delay INTEGER CHECK(delay>0), expiry INTEGER CHECK(expiry>=delay),
 chance REAL CHECK(chance BETWEEN 0 AND 1),
 FOREIGN KEY(no,idx) REFERENCES event_option, CHECK(target>no)
) STRICT;
