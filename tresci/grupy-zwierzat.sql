-- Temat „Grupy zwierząt” (przyroda, klasa 1) z ćwiczeniami. Tylko dodaje dane;
-- ponowne uruchomienie kończy się błędem i niczego nie zmienia (unikalny slug).
-- Temat powstaje jako szkic: uczniowie zobaczą go po kliknięciu „Publikuj temat”.
BEGIN;

INSERT INTO public.topics (slug, subject, grade, title, description, source_content, is_published)
VALUES ('grupy-zwierzat', 'przyroda', 1, 'Grupy zwierząt',
  'Naucz się odróżniać płazy, gady i ssaki.',
  $tresc$Zwierzęta dzielimy na grupy. Dziś poznasz trzy z nich: płazy, gady i ssaki.

PŁAZY
Mają cienką, wilgotną skórę bez łusek.
Najczęściej składają jaja w wodzie. Jaja żaby to skrzek.
Z jaj żaby wykluwają się kijanki. Kijanki rosną i zmieniają się w żaby.

GADY
Mają suchą skórę pokrytą łuskami.
Większość gadów składa jaja na lądzie.
Lubią wygrzewać się na słońcu.

SSAKI
Mają sierść lub włosy.
Karmią swoje młode mlekiem.
Prawie wszystkie ssaki rodzą żywe młode.

UWAGA, ŁATWO SIĘ POMYLIĆ!
Delfin żyje w wodzie, ale nie jest rybą. Jest ssakiem, bo karmi młode mlekiem.
Nietoperz lata, ale nie jest ptakiem. Jest ssakiem, bo ma futerko i karmi młode mlekiem.
Traszka wygląda jak jaszczurka, ale jest płazem, bo ma wilgotną skórę bez łusek.

JAK ROZPOZNAĆ GRUPĘ?
Wilgotna skóra bez łusek? To płaz.
Sucha skóra z łuskami? To gad.
Sierść i mleko dla młodych? To ssak.

PRZYKŁADY
żaba – płaz
ropucha – płaz
traszka – płaz
salamandra – płaz
jaszczurka – gad
wąż – gad
żółw – gad
krokodyl – gad
krowa – ssak
jeż – ssak
delfin – ssak
nietoperz – ssak$tresc$, false);

INSERT INTO public.knowledge_items (topic_id, front, back, position)
SELECT t.id, x.front, x.back, x.position
FROM public.topics t, jsonb_to_recordset($tresc$[{"front":"żaba","back":"płaz","position":0},{"front":"ropucha","back":"płaz","position":1},{"front":"traszka","back":"płaz","position":2},{"front":"salamandra","back":"płaz","position":3},{"front":"jaszczurka","back":"gad","position":4},{"front":"wąż","back":"gad","position":5},{"front":"żółw","back":"gad","position":6},{"front":"krokodyl","back":"gad","position":7},{"front":"krowa","back":"ssak","position":8},{"front":"jeż","back":"ssak","position":9},{"front":"delfin","back":"ssak","position":10},{"front":"nietoperz","back":"ssak","position":11}]$tresc$::jsonb) AS x(front text, back text, position int)
WHERE t.slug = 'grupy-zwierzat';

INSERT INTO public.questions (topic_id, type, prompt, options, correct_answer, explanation, status, position)
SELECT t.id, x.type, x.prompt, NULLIF(x.options, 'null'::jsonb), x.correct_answer, x.explanation, 'approved', x.position
FROM public.topics t, jsonb_to_recordset($tresc$[{"type":"flashcard","prompt":"żaba","options":null,"correct_answer":"Płaz. Ma wilgotną skórę, a jej młode to kijanki.","explanation":"","position":0},{"type":"flashcard","prompt":"ropucha","options":null,"correct_answer":"Płaz. Ma brodawki na skórze, ale nie ma łusek.","explanation":"","position":1},{"type":"flashcard","prompt":"traszka","options":null,"correct_answer":"Płaz. Wygląda jak jaszczurka, ale nie ma łusek.","explanation":"","position":2},{"type":"flashcard","prompt":"salamandra","options":null,"correct_answer":"Płaz. Ma wilgotną skórę bez łusek.","explanation":"","position":3},{"type":"flashcard","prompt":"jaszczurka","options":null,"correct_answer":"Gad. Ma suchą skórę z łuskami.","explanation":"","position":4},{"type":"flashcard","prompt":"wąż","options":null,"correct_answer":"Gad. Nie ma nóg, a jego skórę pokrywają łuski.","explanation":"","position":5},{"type":"flashcard","prompt":"żółw","options":null,"correct_answer":"Gad. Ma pancerz i skórę z łuskami.","explanation":"","position":6},{"type":"flashcard","prompt":"krokodyl","options":null,"correct_answer":"Gad. Ma twardą skórę z łuskami.","explanation":"","position":7},{"type":"flashcard","prompt":"krowa","options":null,"correct_answer":"Ssak. Ma sierść i karmi cielątko mlekiem.","explanation":"","position":8},{"type":"flashcard","prompt":"jeż","options":null,"correct_answer":"Ssak. Ma kolce i sierść, a młode karmi mlekiem.","explanation":"","position":9},{"type":"flashcard","prompt":"delfin","options":null,"correct_answer":"Ssak. Żyje w wodzie, ale karmi młode mlekiem.","explanation":"","position":10},{"type":"flashcard","prompt":"nietoperz","options":null,"correct_answer":"Ssak. Lata, ale ma futerko i karmi młode mlekiem.","explanation":"","position":11},{"type":"mcq","prompt":"Jaką skórę mają płazy?","options":["Wilgotną, bez łusek","Suchą, z łuskami","Pokrytą sierścią","Pokrytą piórami"],"correct_answer":"Wilgotną, bez łusek","explanation":"Płazy, na przykład żaby, mają cienką i wilgotną skórę bez łusek.","position":12},{"type":"mcq","prompt":"Po czym poznasz gada?","options":["Ma suchą skórę z łuskami","Karmi młode mlekiem","Ma pióra","Ma futerko"],"correct_answer":"Ma suchą skórę z łuskami","explanation":"Gady, na przykład jaszczurki, mają suchą skórę pokrytą łuskami.","position":13},{"type":"mcq","prompt":"Czym ssaki karmią swoje młode?","options":["Mlekiem","Owadami","Trawą","Rybami"],"correct_answer":"Mlekiem","explanation":"Wszystkie ssaki karmią młode mlekiem. Stąd ich nazwa: młode ssą mleko.","position":14},{"type":"mcq","prompt":"Co wykluwa się z jaj żaby?","options":["Kijanka","Pisklę","Szczeniak","Mała jaszczurka"],"correct_answer":"Kijanka","explanation":"Z jaj żaby wykluwają się kijanki, które rosną i zmieniają się w żaby.","position":15},{"type":"mcq","prompt":"Do jakiej grupy należy żaba?","options":["Płazy","Gady","Ssaki","Ptaki"],"correct_answer":"Płazy","explanation":"Żaba ma wilgotną skórę bez łusek, więc jest płazem.","position":16},{"type":"mcq","prompt":"Do jakiej grupy należy jaszczurka?","options":["Gady","Płazy","Ssaki","Ryby"],"correct_answer":"Gady","explanation":"Jaszczurka ma suchą skórę z łuskami, więc jest gadem.","position":17},{"type":"mcq","prompt":"Do jakiej grupy należy żółw?","options":["Gady","Płazy","Ssaki","Ryby"],"correct_answer":"Gady","explanation":"Żółw ma pancerz i skórę z łuskami, więc jest gadem.","position":18},{"type":"mcq","prompt":"Do jakiej grupy należy delfin?","options":["Ssaki","Ryby","Płazy","Gady"],"correct_answer":"Ssaki","explanation":"Delfin żyje w wodzie, ale karmi młode mlekiem, więc jest ssakiem.","position":19},{"type":"mcq","prompt":"Do jakiej grupy należy nietoperz?","options":["Ssaki","Ptaki","Gady","Płazy"],"correct_answer":"Ssaki","explanation":"Nietoperz lata, ale ma futerko zamiast piór i karmi młode mlekiem, więc jest ssakiem.","position":20},{"type":"mcq","prompt":"Do jakiej grupy należy traszka?","options":["Płazy","Gady","Ssaki","Ryby"],"correct_answer":"Płazy","explanation":"Traszka przypomina jaszczurkę, ale ma wilgotną skórę bez łusek, więc jest płazem.","position":21},{"type":"mcq","prompt":"Które zwierzę jest gadem?","options":["Krokodyl","Ropucha","Jeż","Krowa"],"correct_answer":"Krokodyl","explanation":"Krokodyl ma skórę z łuskami. Ropucha to płaz, a jeż i krowa to ssaki.","position":22},{"type":"mcq","prompt":"Które zwierzę jest płazem?","options":["Salamandra","Wąż","Kot","Żółw"],"correct_answer":"Salamandra","explanation":"Salamandra ma wilgotną skórę bez łusek. Wąż i żółw to gady, a kot to ssak.","position":23},{"type":"mcq","prompt":"Które zwierzę jest ssakiem?","options":["Jeż","Żaba","Wąż","Traszka"],"correct_answer":"Jeż","explanation":"Jeż ma kolce, ale także sierść, a młode karmi mlekiem.","position":24},{"type":"mcq","prompt":"Mam suchą skórę z łuskami i nie mam nóg. Kim jestem?","options":["Wężem","Żabą","Kotem","Traszką"],"correct_answer":"Wężem","explanation":"Łuski ma gad, a gad bez nóg w tej zagadce to wąż.","position":25},{"type":"mcq","prompt":"Jak odróżnisz traszkę od jaszczurki?","options":["Traszka ma wilgotną skórę bez łusek","Traszka ma sierść","Jaszczurka ma pióra","Jaszczurka karmi młode mlekiem"],"correct_answer":"Traszka ma wilgotną skórę bez łusek","explanation":"Traszka to płaz z wilgotną skórą, a jaszczurka to gad z suchą skórą i łuskami.","position":26}]$tresc$::jsonb)
  AS x(type text, prompt text, options jsonb, correct_answer text, explanation text, position int)
WHERE t.slug = 'grupy-zwierzat';

INSERT INTO public.learning_activities (topic_id, activity_type, title, content, is_enabled, status)
SELECT t.id, x.activity_type, x.title, x.content, true, 'published'
FROM public.topics t, jsonb_to_recordset($tresc$[{"activity_type":"flashcards","title":"Fiszki – jakie to zwierzę?","content":{"mode":"questions"}},{"activity_type":"quiz","title":"Quiz – płaz, gad czy ssak?","content":{"mode":"questions"}},{"activity_type":"matching","title":"Połącz zwierzęta z opisem","content":{"pairs":[{"front":"płazy","back":"mają wilgotną skórę bez łusek"},{"front":"gady","back":"mają suchą skórę z łuskami"},{"front":"ssaki","back":"karmią młode mlekiem"},{"front":"kijanka","back":"młoda żaba"},{"front":"wąż","back":"gad bez nóg"},{"front":"żółw","back":"gad z pancerzem"},{"front":"delfin","back":"ssak, który żyje w wodzie"},{"front":"nietoperz","back":"ssak, który lata"}]}},{"activity_type":"true_false","title":"Prawda czy fałsz?","content":{"statements":[{"text":"Żaba jest płazem.","is_true":true,"explanation":"Żaba ma wilgotną skórę bez łusek."},{"text":"Wąż jest płazem.","is_true":false,"explanation":"Wąż ma suchą skórę z łuskami, więc jest gadem."},{"text":"Delfin jest rybą.","is_true":false,"explanation":"Delfin karmi młode mlekiem, więc jest ssakiem."},{"text":"Nietoperz jest ssakiem.","is_true":true,"explanation":"Nietoperz ma futerko i karmi młode mlekiem."},{"text":"Gady mają sierść.","is_true":false,"explanation":"Gady mają łuski. Sierść mają ssaki."},{"text":"Młode ssaków piją mleko.","is_true":true,"explanation":"Wszystkie ssaki karmią młode mlekiem."},{"text":"Kijanka to młoda żaba.","is_true":true,"explanation":"Kijanka wykluwa się z jaja i zmienia się w żabę."},{"text":"Traszka jest gadem.","is_true":false,"explanation":"Traszka ma wilgotną skórę bez łusek, więc jest płazem."},{"text":"Żółw jest gadem.","is_true":true,"explanation":"Żółw ma pancerz i skórę z łuskami."},{"text":"Skórę płazów pokrywają łuski.","is_true":false,"explanation":"Płazy mają gładką lub brodawkowatą skórę bez łusek."},{"text":"Krokodyl jest gadem.","is_true":true,"explanation":"Krokodyl ma twardą skórę z łuskami."},{"text":"Jeż jest gadem, bo ma kolce.","is_true":false,"explanation":"Jeż ma sierść i karmi młode mlekiem, więc jest ssakiem."}]}}]$tresc$::jsonb) AS x(activity_type text, title text, content jsonb)
WHERE t.slug = 'grupy-zwierzat';

-- „Pory roku” ma zatwierdzone pytania, ale quiz nie był widoczny na stronie tematu.
INSERT INTO public.learning_activities (topic_id, activity_type, title, content, is_enabled, status)
SELECT t.id, 'quiz', 'Quiz – sprawdź się', '{"mode": "questions"}'::jsonb, true, 'published'
FROM public.topics t
WHERE t.slug = 'pory-roku'
  AND NOT EXISTS (SELECT 1 FROM public.learning_activities a WHERE a.topic_id = t.id AND a.activity_type = 'quiz');

COMMIT;
