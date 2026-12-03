"""Approved current-season Sugo display and the two verified source games."""

EARLIER_HTO_LABEL = {
    "htoGameId": 3369564,
    "label": "Michelob Morts",
    "observedAt": "2026-10-26T16:11:06.543974+00:00",
}

def _game(hto_id, svhl_id, day, gf, ga):
    return {
        "htoGameId": hto_id, "svhlGameId": svhl_id, "date": day,
        "opponent": "Sugo Sundays", "bravesGoals": gf, "opponentGoals": ga,
        "htoSource": ("https://www.htosports.com/teams/default.asp?u=BRAVESHOCKEY"
                      f"&s=hockey&sportsHQ=BRAVESHOCKEY&gameID={hto_id}&p=boxscore"),
        "svhlSource": (f"https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=570"
                       f"&gameid={svhl_id}&page_type=Adult"),
    }

REVIEWED_GAMES = (
    _game(3369564, 127783, "2026-10-04", 2, 3),
    _game(3375685, 128098, "2026-11-15", 4, 6),
)

def valid_sugo_proof(proof):
    """Verify the new observations alongside the immutable October observation."""
    rows = [g for g in proof.get("sameGamePairs", []) if g.get("divisionName") == "Sugo Sundays"]
    if len(rows) != 1:
        return False
    old = rows[0]
    reviewed = proof.get("sugoReviewedGames")
    return (proof.get("generatedUTC") == EARLIER_HTO_LABEL["observedAt"]
            and proof.get("franchiseHistoryMerged") is False
            and all(type(old.get(k)) is int for k in ("htogameId", "bravesGoals", "opponentGoals"))
            and old.get("gameTime") == "8:15PM"
            and old.get("htogameId") == EARLIER_HTO_LABEL["htoGameId"]
            and old.get("htoRecordedOpponent") == EARLIER_HTO_LABEL["label"]
            and old.get("scope") == "THIS_COMPLETED_GAME_ONLY"
            and old.get("historicalFranchiseMergeAuthorized") is False
            and old.get("htoSourceSHA256") == "7b4c2ae4846250b0bad5be782625fa5f1ae46318788cac5cd901343e867f55d4"
            and old.get("svhlSourceSHA256") == "37b45f5edb9b3769260704cfa99236321974ad3a5578289bf15fd8de910466e2"
            and old.get("htoSource") == REVIEWED_GAMES[0]["htoSource"]
            and old.get("svhlSource") == "https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=570&teamid=13709&page_type=Adult"
            and (old.get("date"),old.get("bravesGoals"),old.get("opponentGoals"),old.get("result")) == ("2026-10-04",2,3,"L")
            and proof.get("sugoSourcesObservedAtUTC") == "2026-12-03T13:28:41+00:00"
            and reviewed == list(REVIEWED_GAMES)
            and all(type(g[k]) is int for g in reviewed
                    for k in ("htoGameId", "svhlGameId", "bravesGoals", "opponentGoals")))

def _totals_match(observed, expected):
    return (isinstance(observed, dict) and observed == expected
            and all(type(value) is int for value in observed.values()))

def is_reviewed_sugo_entry(entry):
    """Accept exactly the reviewed two losses, with the earlier name confined to October."""
    totals = {"gp": 2, "w": 0, "l": 2, "t": 0, "gf": 6, "ga": 9}
    games = [{"date": g["date"], "result": "L", "gf": g["bravesGoals"],
              "ga": g["opponentGoals"]} for g in REVIEWED_GAMES]
    return (entry.get("name") == entry.get("leagueDisplayAlias") == entry.get("canonicalName") == "Sugo Sundays"
            and entry.get("sourceNames") == {"workbook": None, "hto": "Sugo Sundays"}
            and entry.get("historicalWorkbookReport") is None
            and entry.get("historicalRecordsAreLimited") is True
            and entry.get("verification") == "VERIFIED_CURRENT_NAME_ALIAS_ONLY"
            and entry.get("identityScope") == "HTO_CURRENT_GAME_ONLY"
            and type(entry.get("sourceHTOGames")) is int
            and entry.get("sourceHTOGames") == 2
            and entry.get("reviewedGameIds") == [g["htoGameId"] for g in REVIEWED_GAMES]
            and all(type(game_id) is int for game_id in entry["reviewedGameIds"])
            and entry.get("earlierHtoLabel") == EARLIER_HTO_LABEL
            and type(entry["earlierHtoLabel"]["htoGameId"]) is int
            and all(_totals_match(entry.get(k), totals) for k in ("regularSeason","allTime"))
            and _totals_match(entry.get("playoffs"), dict.fromkeys(totals, 0))
            and entry.get("lastFive") == games
            and entry.get("sourceLinks",{}).get("hto") == REVIEWED_GAMES[0]["htoSource"]
            and entry.get("sourceLinks",{}).get("svhl") == "https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=570&teamid=13709&page_type=Adult")

def is_october_sugo_entry(entry):
    """Only the previously published one-game identity can be migrated automatically."""
    totals = {"gp": 1, "w": 0, "l": 1, "t": 0, "gf": 2, "ga": 3}
    return (entry.get("name") == entry.get("leagueDisplayAlias") == "Sugo Sundays"
            and entry.get("canonicalName") == "Michelob Morts"
            and entry.get("sourceNames") == {"workbook": None, "hto": "Michelob Morts"}
            and entry.get("identityScope") == "HTO_CURRENT_GAME_ONLY"
            and entry.get("verification") == "VERIFIED_CURRENT_NAME_ALIAS_ONLY"
            and entry.get("historicalWorkbookReport") is None
            and entry.get("historicalRecordsAreLimited") is True
            and type(entry.get("sourceHTOGames")) is int
            and entry.get("sourceHTOGames") == 1
            and all(_totals_match(entry.get(k), totals) for k in ("regularSeason","allTime"))
            and _totals_match(entry.get("playoffs"), dict.fromkeys(totals, 0))
            and entry.get("lastFive") == [{"date": "2026-10-04","result": "L","gf": 2,"ga": 3}]
            and entry.get("sourceLinks",{}).get("hto") == REVIEWED_GAMES[0]["htoSource"]
            and entry.get("sourceLinks",{}).get("svhl") == "https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=570&teamid=13709&page_type=Adult")
