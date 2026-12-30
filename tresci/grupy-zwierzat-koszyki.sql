-- Ćwiczenie „Koszyki” w temacie „Grupy zwierząt”. Wymaga migracji
-- 20261230120000_allow_sorting_activity.sql. Tylko dodaje dane.
INSERT INTO public.learning_activities (topic_id, activity_type, title, content, is_enabled, status)
SELECT t.id, 'sorting', 'Włóż zwierzęta do koszyków', $tresc${
  "groups": ["Płazy", "Gady", "Ssaki"],
  "items": [
    {"text": "żaba", "group": 0, "hint": "Ma wilgotną skórę bez łusek, a jej młode to kijanki."},
    {"text": "ropucha", "group": 0, "hint": "Ma brodawki na skórze, ale nie ma łusek ani sierści."},
    {"text": "traszka", "group": 0, "hint": "Wygląda jak jaszczurka, ale ma wilgotną skórę bez łusek."},
    {"text": "salamandra", "group": 0, "hint": "Ma wilgotną skórę bez łusek."},
    {"text": "jaszczurka", "group": 1, "hint": "Ma suchą skórę z łuskami."},
    {"text": "wąż", "group": 1, "hint": "Nie ma nóg, a jego skórę pokrywają łuski."},
    {"text": "żółw", "group": 1, "hint": "Ma pancerz i skórę z łuskami."},
    {"text": "krokodyl", "group": 1, "hint": "Ma twardą skórę z łuskami."},
    {"text": "krowa", "group": 2, "hint": "Ma sierść i karmi młode mlekiem."},
    {"text": "jeż", "group": 2, "hint": "Ma kolce i sierść, a młode karmi mlekiem."},
    {"text": "delfin", "group": 2, "hint": "Żyje w wodzie, ale karmi młode mlekiem."},
    {"text": "nietoperz", "group": 2, "hint": "Lata, ale ma futerko i karmi młode mlekiem."}
  ]
}$tresc$::jsonb, true, 'published'
FROM public.topics t
WHERE t.slug = 'grupy-zwierzat'
  AND NOT EXISTS (SELECT 1 FROM public.learning_activities a WHERE a.topic_id = t.id AND a.activity_type = 'sorting');
