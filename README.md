# Strefa Nauki

Ćwiczenia online dla uczniów klas 1–3 szkoły podstawowej. Dwa ekrany:

- `/admin` – edytor materiałów dla administratora (logowanie e-mail/hasło),
- `/learn/:temat` – publiczne ćwiczenia dla ucznia, bez konta i bez podawania danych.

## Jak zacząć (administrator)

1. Otwórz `/admin` i zarejestruj konto.
2. **Pierwsze zarejestrowane konto automatycznie otrzymuje uprawnienia administratora.**
3. Utwórz temat: wybierz przedmiot i klasę, podaj tytuł, wklej materiał lub zaimportuj plik `.txt` / `.csv` / `.tsv` (dwie kolumny: słówko i tłumaczenie).
4. Zapisz szkic (można wrócić do niego później z listy tematów).
5. Kliknij „Generuj ćwiczenia (AI)” – serwer utworzy fiszki i pytania zamknięte na podstawie Twojej treści.
6. Sprawdź wygenerowane ćwiczenia: popraw tekst, usuń błędne, zatwierdź dobre.
7. Kliknij „Publikuj temat” i udostępnij uczniom publiczny adres `/learn/<temat>`.

## Konfiguracja i sekrety

- Baza danych, logowanie i hosting działają na Supabase – zmienne `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY` są już ustawione w środowisku.
- Generowanie AI działa w funkcji serwerowej `generate-questions`. Klucz API dostawcy AI jest przechowywany jako sekret tej funkcji i **nigdy nie trafia do przeglądarki**. Gdy sekret nie jest ustawiony, edytor wyświetla jasny komunikat zamiast udawać wygenerowane ćwiczenia.
- Publikacja tematu wymaga przynajmniej jednego zatwierdzonego ćwiczenia – szkice i odrzucone pytania są niedostępne publicznie.

## Bezpieczeństwo

- Zapisy (tworzenie, edycja, publikacja) dozwolone tylko dla kont z uprawnieniami administratora – egzekwowane na serwerze ( polityki dostępu do bazy), nie w przeglądarce.
- Publicznie czytelne są wyłącznie opublikowane tematy i zatwierdzone pytania.
- Aplikacja nie zbiera imion, e-maili ani żadnych danych uczniów; wyniki ćwiczeń nie są zapisywane.

## Testy i weryfikacja

```bash
npm test        # testy jednostkowe: parsowanie materiału, punktacja quizu, reguły dostępu
npm run build   # weryfikacja kompilacji
```

## Wdrożenie

Projekt to aplikacja Vite + React; hosting i baza są spójne z Supabase. Zmiany w funkcji serwerowej AI wdrażane są automatycznie razem z projektem.
