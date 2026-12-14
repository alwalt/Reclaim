import sqlite3
import unittest
from unittest.mock import Mock
from app import SCHEMA, Card, store
from readwise_sync import sync


class SyncTests(unittest.TestCase):
    def test_paging_replay_changes(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.row_factory=sqlite3.Row
        db.executescript(SCHEMA)
        with db:
            store(db,Card(source="readwise",kind="highlight",body="one",external_id="1"))
            store(db,Card(body="personal"))
            db.execute("UPDATE cards SET favorite=1 WHERE external_id='1'")
        def page(hid,body,cursor=None,deleted=False):
            return dict(nextPageCursor=cursor,results=[dict(user_book_id=8,title="Book",
                highlights=[dict(id=hid,text=body,is_deleted=deleted,note="private")])])
        first=page(1,"one","cursor")
        second=page(2,"two")
        with self.assertRaises(TimeoutError):
            sync(db,Mock(side_effect=[first,TimeoutError()]))
        self.assertIsNone(db.execute("SELECT since FROM readwise_state").fetchone())
        fetch=Mock(side_effect=[first,second])
        report=sync(db,fetch)
        self.assertEqual((report["unchanged"],report["created"]),(1,1))
        self.assertIn("pageCursor=cursor",fetch.call_args.args[0])
        fetch=Mock(return_value=page(1,"edited"))
        self.assertEqual(sync(db,fetch)["updated"],1)
        self.assertIn("updatedAfter=",fetch.call_args.args[0])
        self.assertEqual(sync(db,lambda _:page(2,None,deleted=True))["deactivated"],1)
        self.assertEqual([tuple(r) for r in db.execute("SELECT body,favorite FROM cards WHERE active=1 ORDER BY id")],[("edited",1),("personal",0)])
        self.assertEqual(sync(db,lambda _:dict(nextPageCursor=None,results=[dict(user_book_id=8,is_deleted=True)]))["deactivated"],1)
