import copy
from html import escape
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import refresh_record_sources as refresh

FIXTURES = Path(__file__).parent/'fixtures'

class SourceRefreshTests(unittest.TestCase):
    def setUp(self):
        self.history = refresh.read_json(refresh.ROOT/'widgets/history-records.json')
        self.book = refresh.read_json(refresh.ROOT/'widgets/player-record-book.json')

    def test_completed_schedule_only(self):
        rows = refresh.parse_schedule((FIXTURES/'record-refresh-schedule.html').read_text(), refresh.BASE, 'Winter 2026/2027')
        self.assertEqual([refresh.game_id(r['href']) for r in rows], ['3356177','3356178','3369564','3375601'])

    def test_public_boxscore_capture(self):
        row = dict(href=refresh.BASE+'?u=BRAVESHOCKEY&p=boxscore&gameID=3356177', text='9/20/26 L 3 - 0', season='Winter 2026/2027')
        game = refresh.parse_boxscore((FIXTURES/'record-refresh-boxscore.html').read_text(), row)
        self.assertIn('REGULAR SEASON',game['heading'])
        self.assertTrue(any(r['players'] for t in game['tables'] for r in t['rows']))

    def test_incomplete_pages_rejected(self):
        with self.assertRaises(ValueError): refresh.parse_schedule('<html>Unavailable</html>',refresh.BASE,'Winter 2026/2027')
        with self.assertRaises(ValueError): refresh.parse_boxscore('<html>Unavailable</html>',dict(href=refresh.BASE,text='9/20/26'))
        with self.assertRaises(ValueError): refresh.parse_records('<html>Unavailable</html>')

    def test_complete_record_page_round_trip(self):
        html = '<div class="pageModCol">'
        for group in self.history['groups']:
            html += '<div class="modGroupAboveHeadingMain">'+escape(group['section'])+'</div>'
            html += '<div class="modGroupAboveHeading">'+escape(group['category'])+'</div>'
            html += '<div class="modGroupWrapper"><div class="modGroupSubHeading">'+escape(group['period'])+'</div><div class="modGroupDetailsWrapper">'
            html += ''.join('<div class="modGroupItem">'+escape(item)+'</div>' for item in group['items'])
            html += '</div></div>'
        groups = refresh.parse_records(html+'</div>')
        self.assertEqual(refresh.inventory(groups),refresh.inventory(self.history['groups']))

    def test_native_source_preserves_unresolved_legacy_goalie_without_guessing_identity(self):
        records = refresh.read_json(refresh.ROOT/'widgets/history-records.json')
        lines = [item for group in records['groups'] for item in group['items']]
        # The native HTO legacy rental-goalie name has unresolved encoding.
        # Its two official record values must remain, without guessing identity.
        self.assertEqual(len([x for x in lines if x.startswith('2 - R') and 'Goali' in x and x.endswith('(2016)')]),1)
        self.assertEqual(len([x for x in lines if x.startswith('3.50 - R') and 'Goali' in x and x.endswith('(2016)')]),1)
        self.assertEqual(records['entryCount'], len(lines))

    def test_explicit_utf8_json_round_trip_on_windows_locale(self):
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'unicode.json'
            path.write_text('{"name":"Rènt Goaliê"}', encoding='utf-8')
            self.assertEqual(refresh.read_json(path), {'name':'Rènt Goaliê'})

    def test_unmodified_book_retains_metadata(self):
        history,book = refresh.sync_published(self.history,self.book,copy.deepcopy(self.history['groups']),'later')
        self.assertEqual(history,self.history)
        self.assertEqual(book,self.book)

    def test_order_only_htorecords_change_updates_widget_without_touching_player_book(self):
        # Native HTO category sorting must refresh the history display
        # even though no source record value or player identity changed.
        source=copy.deepcopy(self.history['groups'])
        source[0],source[1]=source[1],source[0]
        self.assertEqual(refresh.inventory(source),refresh.inventory(self.history['groups']))
        revised,book=refresh.sync_published(self.history,self.book,source,'later')
        self.assertEqual(revised['groups'],source)
        self.assertEqual(revised['entryCount'], self.history['entryCount'])
        self.assertEqual(revised['capturedAt'],self.history['capturedAt'])
        self.assertEqual(revised['displayVerifiedAt'],'later')
        self.assertEqual(book,self.book)
        self.assertEqual(refresh.inventory(revised['groups']),refresh.inventory(self.history['groups']))

    def test_seven_native_date_renderings_reconcile_with_identical_statistics(self):
        aliases = [
            ("Team Records","Summer - Longest Winning Streak","Season",
             "5 - 2017-05-28 to 2017-06-25 (2017)",
             "5 - May 28 - Jun 25, 2017 (2017)"),
            ("Team Records","Summer - Longest Point Streak","Season",
             "5 - 2013-06-02 to 2013-07-07 (2013)",
             "5 - Jun 2 - Jul 7, 2013 (2013)"),
            ("Team Records","Summer - Longest Point Streak","Season",
             "5 - 2017-05-28 to 2017-06-25 (2017)",
             "5 - May 28 - Jun 25, 2017 (2017)"),
            ("Team Records","Summer - Most Team Goals","Game",
             "13 - vs. Village Idiots (13-4) (2016-05-15)",
             "13 - vs. Village Idiots (13-4) (May 15, 2016)"),
            ("Team Records","Summer - Most Team Goals","Game",
             "13 - vs. Lost In the Sauce (13-4) (2016-07-17)",
             "13 - vs. Lost In the Sauce (13-4) (Jul 17, 2016)"),
            ("Team Records","Summer - Most Team Goals","Playoffs",
             "12 - vs. Mohawks Hockey (12-3) (2015-07-26)",
             "12 - vs. Mohawks Hockey (12-3) (Jul 26, 2015)"),
            ("Team Records","Summer - Largest Winning Margin","Game",
             "10 - vs. Young Guns (11-1) (2017-06-18)",
             "10 - vs. Young Guns (11-1) (Jun 18, 2017)")
        ]
        updated=copy.deepcopy(self.history["groups"])
        for section,category,period,old,new in aliases:
            from record_source_date_identity import canonical_record_text
            groups=[g for g in updated if (g["section"],g["category"],g["period"])==
                    (section,category,period)
                    and any(canonical_record_text(v)==canonical_record_text(old)
                            for v in g["items"])]
            self.assertEqual(len(groups),1,old)
            items=groups[0]["items"]
            idx=next(i for i,v in enumerate(items)
                     if canonical_record_text(v)==canonical_record_text(old))
            items[idx]=new if items[idx]==old else old
        self.assertEqual(sum(len(g["items"]) for g in updated), self.history["entryCount"])
        self.assertNotEqual(refresh.inventory(updated),refresh.inventory(self.history["groups"]))
        self.assertEqual(refresh.semantic_inventory(updated),
                         refresh.semantic_inventory(self.history["groups"]))
        output,book=refresh.sync_published(self.history,self.book,updated,"later")
        self.assertEqual(output["entryCount"], self.history["entryCount"])
        self.assertEqual(output["groups"],updated)
        self.assertEqual(book,self.book,"Team date-only changes must not rewrite player records")

    def test_date_changes_do_not_permit_new_scores_or_changed_calendar_days(self):
        groups=copy.deepcopy(self.history["groups"])
        from record_source_date_identity import canonical_record_text
        original="13 - vs. Village Idiots (13-4) (2016-05-15)"
        target=next(g for g in groups if any(canonical_record_text(x)==original for x in g["items"]))
        pos=next(i for i,v in enumerate(target["items"]) if canonical_record_text(v)==original)
        target["items"][pos]="13 - vs. Village Idiots (14-4) (May 15, 2016)"
        with self.assertRaisesRegex(ValueError,"removed or revised"):
            refresh.sync_published(self.history,self.book,groups,"later")
        target["items"][pos]="13 - vs. Village Idiots (13-4) (May 16, 2016)"
        with self.assertRaisesRegex(ValueError,"removed or revised"):
            refresh.sync_published(self.history,self.book,groups,"later")
        target["items"][pos]="13 - vs. Changed Opponent (13-4) (May 15, 2016)"
        with self.assertRaisesRegex(ValueError,"removed or revised"):
            refresh.sync_published(self.history,self.book,groups,"later")

    def test_invalid_date_strings_rejected_not_guessed(self):
        groups=copy.deepcopy(self.history["groups"])
        from record_source_date_identity import canonical_record_text
        original="13 - vs. Village Idiots (13-4) (2016-05-15)"
        target=next(g for g in groups if any(canonical_record_text(x)==original for x in g["items"]))
        pos=next(i for i,v in enumerate(target["items"]) if canonical_record_text(v)==original)
        target["items"][pos]="13 - vs. Village Idiots (13-4) (Feb 30, 2016)"
        with self.assertRaisesRegex(ValueError,"RECORD_DATE_RENDER_UNQUALIFIED"):
            refresh.sync_published(self.history,self.book,groups,"later")

    def test_historical_removal_rejected(self):
        groups=copy.deepcopy(self.history['groups']); groups[0]['items'].pop()
        with self.assertRaises(ValueError): refresh.sync_published(self.history,self.book,groups,'later')

    def test_verified_identity_addition_preserves_existing_entries(self):
        pid,p=next(iter(self.book['players'].items()))
        groups=copy.deepcopy(self.history['groups'])
        groups.append(dict(section='Individual Records',category='Future Test',period='Game',items=[f"9 - {p['name']} (October 20, 2026)"]))
        history,book=refresh.sync_published(self.history,self.book,groups,'later')
        self.assertEqual(history['entryCount'],self.history['entryCount']+1)
        self.assertEqual(book['players'][pid]['entries'][:-1],p['entries'])
        self.assertEqual(book['players'][pid]['entries'][-1]['value'],'9')

    def test_unknown_identity_rejected(self):
        groups=copy.deepcopy(self.history['groups'])
        groups.append(dict(section='Individual Records',category='Future Test',period='Game',items=['9 - Unverified Person (October 20, 2026)']))
        with self.assertRaises(ValueError): refresh.sync_published(self.history,self.book,groups,'later')

    def test_utf8_html_preserves_accented_record_names(self):
        html = '<meta charset="utf-8"><div class="pageModCol">'
        for section in ('Individual Records','Team Records'):
            html += '<div class="modGroupAboveHeadingMain">'+section+'</div><div class="modGroupAboveHeading">Goals</div><div class="modGroupWrapper"><div class="modGroupSubHeading">Game</div><div class="modGroupDetailsWrapper"><div class="modGroupItem">2 - Rènt Goaliê (2016)</div></div></div>'
        groups = refresh.parse_records((html+'</div>').encode('utf-8'))
        self.assertEqual(groups[0]['items'][0],'2 - Rènt Goaliê (2016)')

    def test_history_source_refresh_disclosure(self):
        self.assertEqual(self.history['source']['url'], refresh.RECORDS)
        self.assertEqual(self.history['source']['authority'], 'OFFICIAL_HTO_PUBLIC_READBACK')
        policy = self.history['stalePolicy']
        self.assertIn('HTO', policy)
        self.assertTrue(
            ('Scheduled refresh' in policy and 'manual review' in policy)
            or ('snapshot' in policy and 'no new ranking or eligibility is inferred' in policy))
        self.assertEqual(self.history['entryCount'], sum(len(g['items']) for g in self.history['groups']))

    def test_transient_non_html_source_retries_and_preserves_bytes(self):
        from types import SimpleNamespace
        class Session:
            def __init__(self):
                self.calls = []
                self.responses = [
                    SimpleNamespace(status_code=200, headers={'Content-Type':'text/plain'}, content=b'Service temporarily unavailable'),
                    SimpleNamespace(status_code=200, headers={'Content-Type':'text/html; charset=utf-8'}, content=b'<html>R\\xc3\\xa8nt Goali\\xc3\\xaa</html>'),
                ]
            def get(self, url, **kwargs):
                self.calls.append(kwargs)
                return self.responses.pop(0)
        session=Session()
        delays=[]
        data=refresh.fetch(session,refresh.RECORDS,sleep_fn=delays.append)
        self.assertEqual(data,b'<html>R\\xc3\\xa8nt Goali\\xc3\\xaa</html>')
        self.assertEqual(len(session.calls),2)
        self.assertEqual(delays,[1])
        self.assertTrue(all(x['allow_redirects'] is False for x in session.calls))

    def test_persistent_wrong_content_type_stays_failed(self):
        from types import SimpleNamespace
        class Session:
            def __init__(self): self.attempts=0
            def get(self, url, **kwargs):
                self.attempts+=1
                return SimpleNamespace(status_code=200,headers={'Content-Type':'text/plain'},content=b'not HTO HTML')
        s=Session()
        with self.assertRaisesRegex(ValueError,'Unexpected HTO response: .*responseSHA256.*attempts'):
            refresh.fetch(s,refresh.RECORDS,sleep_fn=lambda _:None)
        self.assertEqual(s.attempts,3)

    def test_redirect_never_retried_or_followed(self):
        from types import SimpleNamespace
        class Session:
            def __init__(self):self.attempts=0
            def get(self, url, **kwargs):
                self.assert_false=kwargs['allow_redirects'] is False
                self.attempts+=1
                return SimpleNamespace(status_code=302,headers={'Content-Type':'text/html'},content=b'')
        s=Session()
        with self.assertRaisesRegex(ValueError,'Unexpected HTO response'):
            refresh.fetch(s,refresh.RECORDS,sleep_fn=lambda _:None)
        self.assertTrue(s.assert_false)
        self.assertEqual(s.attempts,1)

    def test_403_denial_never_downgraded_to_success(self):
        from types import SimpleNamespace
        class Session:
            def __init__(self):self.attempts=0
            def get(self, url, **kwargs):
                self.attempts+=1
                return SimpleNamespace(status_code=403,headers={'Content-Type':'text/html'},content=b'<html>denied</html>')
        s=Session()
        with self.assertRaisesRegex(ValueError,'Unexpected HTO response'):
            refresh.fetch(s,refresh.RECORDS,sleep_fn=lambda _:None)
        self.assertEqual(s.attempts,1)

    def test_retry_bound_cannot_be_bypassed(self):
        with self.assertRaisesRegex(ValueError,'Invalid bounded'):
            refresh.fetch(None,refresh.RECORDS,max_attempts=30)

    def test_non_htos_scheme_is_rejected_before_get(self):
        with self.assertRaisesRegex(ValueError,'Unexpected source host or path'):
            refresh.fetch(None,'http://www.htosports.com/teams/default.asp?u=BRAVESHOCKEY&p=records')

    def test_source_host_restricted(self):
        with self.assertRaises(ValueError): refresh.game_id('https://example.com/teams/default.asp?u=BRAVESHOCKEY&p=boxscore&gameID=1')

if __name__=='__main__': unittest.main()
