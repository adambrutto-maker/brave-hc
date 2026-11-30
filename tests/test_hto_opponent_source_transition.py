"""Regression tests for the named same-game update and exact HTO Stats headings."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from collect_hto_completed_scores import EXPECTED_FOUR, matches_audited_score
from build_private_online_opponent_ledger import Hold, parse_team_totals

class OpponentSourceTransition(unittest.TestCase):
    def test_named_scorecard_change_is_bound_to_one_game(self):
        gid=3369564
        expected=EXPECTED_FOUR[gid]
        game=dict(opponentExact="Sugo Sundays",date="2026-10-04",gf=2,ga=3)
        self.assertTrue(matches_audited_score(game,gid,expected))
        self.assertTrue(matches_audited_score(dict(game,opponentExact="Michelob Morts"),gid,expected))
        for override in (dict(date="2026-10-05"),dict(gf=4),dict(opponentExact="Another Team")):
            self.assertFalse(matches_audited_score(dict(game,**override),gid,expected))
        self.assertFalse(matches_audited_score(game,3375601,expected))

    def test_stats_headers_accept_only_verified_layouts(self):
        self.assertEqual(parse_team_totals("TEAM STATS GP GF GA PPO PK% 5 12 23"),(5,12,23))
        self.assertEqual(parse_team_totals("TEAM STATS GP GF GA PPO PP% PK% PIM 10 26 48 6 17% 67% 14"),(10,26,48))
        with self.assertRaises(Hold):
            parse_team_totals("TEAM STATS GF GP GA PPO PP% PK% PIM 26 10 48")
        with self.assertRaises(Hold):
            parse_team_totals("TEAM STATS GP GF GA PPO PK% 5 12 23 TEAM STATS GP GF GA PPO PK% 5 12 23")

if __name__=="__main__":
    unittest.main()
