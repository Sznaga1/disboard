# Disboard — prywatny tracker anime

Tracker anime działający w całości w przeglądarce. Dane o anime pobiera sam z AniList i MyAnimeList. Liczy dokładny czas oglądania razem z rewatchami. Pokazuje premiery i harmonogram odcinków, a na stronie głównej ma centrum **No Game No Life** z licznikiem „Jak długo czekam na drugi sezon No Game No Life”.

Nie potrzebuje serwera ani płatnego hostingu.

---

## Uruchomienie

### Opcja A: GitHub Pages (polecana, darmowa, z automatycznym feedem newsów)

1. Załóż konto na github.com i utwórz nowe repozytorium, np. `disboard` (publiczne).
2. Wgraj **zawartość** tego folderu do repozytorium. Najprościej przez *Add file → Upload files*: przeciągnij wszystkie pliki i foldery, także `.github`.
   Folder `.github` bywa ukryty w systemie. Jeśli go nie widzisz, włącz pokazywanie ukrytych plików albo dodaj plik `.github/workflows/ngnl-feed.yml` ręcznie przez *Add file → Create new file*.
3. Wejdź w *Settings → Pages*. W „Source” wybierz *Deploy from a branch*, gałąź `main`, folder `/ (root)` i kliknij *Save*.
4. Po 1–2 minutach aplikacja będzie pod adresem `https://TWÓJ-LOGIN.github.io/disboard/`.
5. Feed newsów NGNL: wejdź w zakładkę *Actions*, wybierz „Feed NGNL” i kliknij *Run workflow*. Potem workflow uruchamia się sam co 4 godziny.
   Jeśli krok „Zapisz zmiany” kończy się błędem uprawnień, ustaw *Settings → Actions → General → Workflow permissions* na **Read and write permissions**.

Na telefonie otwórz ten adres i wybierz „Dodaj do ekranu głównego”. Aplikacja uruchomi się wtedy jak zwykła aplikacja, bez paska przeglądarki.

### Opcja B: Netlify Drop (30 sekund, bez konta GitHub)

Przeciągnij cały folder na https://app.netlify.com/drop. Wszystko działa poza automatycznym feedem RSS, bo ten wymaga GitHub Actions. Newsy o NGNL z MyAnimeList działają normalnie.

### Opcja C: lokalnie z dysku

Kliknij dwukrotnie `index.html`. Tracker, wyszukiwarka, premiery, statystyki i newsy z MyAnimeList działają. Z dysku nie wczyta się tylko lokalny plik feedu i nie działa tryb offline aplikacji. Pełną wersję lokalnie uruchomisz poleceniem `python -m http.server` w tym folderze i otwarciem `http://localhost:8000`.

---

## Gdzie są moje dane i jak ich nie stracić

- Lista, historia i rewatche zapisują się **w przeglądarce, w której ich używasz**. Bez logowania nic nie trafia na żaden serwer.
- **Logowanie przez Google = ta sama lista na każdym urządzeniu.** Pod adresem https://sznaga1.github.io/disboard/ kliknij „Zaloguj” w górnym pasku. Lista zostaje lokalnie (działa bez internetu), a jej lustro leży w projekcie Firebase, do którego dostęp ma tylko Twoje konto (reguły Firestore: `users/{uid}`). Zmiany przechodzą między urządzeniami w kilka sekund, a zmiany z dwóch urządzeń łączą się tytuł po tytule. Z pliku otwartego z dysku logowanie nie działa (Google wymaga adresu https); karta „Konto i synchronizacja” w Ustawieniach pokazuje, jak przenieść listę. Kod: `js/cloud.js`, testy: `tests/cloud.test.mjs`.
- Lista leży w bazie IndexedDB przeglądarki, więc nie ma limitu ok. 5 MB z localStorage. Starsze wersje trzymały ją w localStorage: przy pierwszym uruchomieniu nowej wersji lista przenosi się sama, stara kopia zostaje nietknięta, a w *Ustawienia i kopie* pojawia się kopia „Sprzed przeniesienia do IndexedDB”. W sekcji „O aplikacji” widać, gdzie lista jest zapisana.
- **Bez logowania telefon i komputer mają osobne listy.** Przenosisz je wtedy eksportem JSON na jednym urządzeniu i importem na drugim (*Ustawienia i kopie*).
- **Kopia do folderu na dysku** (Chrome i Edge na komputerze): w *Ustawienia i kopie* kliknij „Wybierz folder…” i wskaż np. `D:\App\disboard`. Aplikacja utworzy w nim folder „Disboard - kopie listy” i sama zapisuje tam pełną kopię JSON po zmianach (najpóźniej po 2 minutach) i co godzinę. Zapisuje jeden plik na dzień i trzyma 30 ostatnich dni. Kopia przetrwa wyczyszczenie danych przeglądarki. Przywracasz ją przez Import → Kopia Disboard (JSON). Folderu z kodem aplikacji aplikacja nie przyjmie, żeby kopie nie trafiły do repozytorium.
- Aplikacja sama robi kopię w przeglądarce raz na godzinę i trzyma ją 7 dni. To chroni przed pomyłką, ale nie przed wyczyszczeniem danych przeglądarki. Gdy baza kopii nie odpowiada, kopia zostaje tylko w pamięci karty: Ustawienia oznaczają ją wtedy „tylko w tej karcie”, a aplikacja co 30 sekund próbuje bazy ponownie.
- **Zepsuta lista nie nadpisze dzisiejszej kopii.** Obie kopie, w przeglądarce i w folderze, to jeden plik na dzień, aktualizowany w ciągu dnia. Jeśli z listy nagle zniknie sporo tytułów (co najmniej 5 i 5% listy), dzisiejsza kopia zostaje nietknięta, a nowsza wersja zapisuje się obok z dopiskiem „-mniejsza”. Pojawia się też jedno ostrzeżenie dziennie. Gdy lista wróci do dawnej wielkości, kopie znów zapisują się normalnie. Kod: `backupShrunk` w `js/db.js`.
- Linki z kanałów RSS i z AniList otwierają się tylko wtedy, gdy prowadzą na `http(s)://` (`safeUrl` w `js/util.js`). Inne adresy, np. `javascript:`, aplikacja zamienia na pusty link.
- **Regularnie rób eksport JSON.** Po 2 tygodniach bez kopii aplikacja sama o tym przypomni. Plik JSON odtwarza wszystko: sesje, rewatche, daty i notatki.
- **Kilka kart naraz jest bezpieczne.** Zmiana w jednej karcie od razu pojawia się w pozostałych, np. plus na wynikach wyszukiwania zamienia się w status. Gdy dwie karty zapiszą prawie jednocześnie, zmiany łączą się tytuł po tytule. Przy sporze o to samo anime wygrywa nowsza zmiana. Karta leżąca w tle niczego już nie nadpisze.
- Awaria AniList nie psuje listy. Każdy wpis ma zapisaną kopię danych, a aplikacja pokazuje wtedy ostatnio pobrane informacje z oznaczeniem daty.

Eksport jest dostępny w trzech formatach:

| Format | Do czego |
|---|---|
| JSON | pełna kopia zapasowa, import 1:1 |
| CSV | Excel (średniki i polskie znaki działają od razu) |
| XML | format MyAnimeList, do importu na MAL lub AniList |

Import obsługuje JSON z tej aplikacji, eksport XML z MyAnimeList oraz CSV z kolumną „AniList ID” lub „MAL ID”.

---

## Rozszerzenie do przeglądarki (Brave, Chrome, Edge)

Lista „Oglądam” pod ikoną obok paska adresu, bez otwierania strony. Kliknięcie **+1** zapisuje obejrzany odcinek, a **−1** cofa pomyłkę. Pole wyszukiwania znajduje dowolny tytuł z listy, a zakładki (Oglądam, Planuję, Wstrzymane, Obejrzane, Porzucone) pokazują listę w dwóch kolumnach kart jak na stronie. Kolory biorą się z motywu wybranego w Disboard (`extension/themes.css` to kopia `css/themes.css`). Skrót: **Alt+Shift+D**.

- **Powiadomienia:** dzwonek w okienku pokazuje te same powiadomienia co strona, a liczba na ikonce mówi, ile jest nieprzeczytanych. Otwarcie dzwonka (w okienku albo na stronie) oznacza je jako przeczytane wszędzie. Nowe pojawiają się też na pulpicie; wyłącza to „Pokazuj też na pulpicie” w okienku. Gdy strona jest zamknięta, a przeglądarka działa, rozszerzenie samo wykrywa nowe odcinki i premiery z listy (sprawdza co 15 minut) i dopisuje powiadomienie do listy w chmurze. Newsy NGNL i kontynuacje nadal wykrywa tylko strona.

- **Instalacja:** `brave://extensions` → włącz „Tryb dewelopera” → „Załaduj rozpakowane” → wskaż folder `extension`. Potem kliknij ikonę Disboard i „Zaloguj przez Google” (to samo konto co na stronie).
- **Skąd ma listę:** loguje się do tego samego Firebase co strona i czyta listę z chmury, a co 15 minut sprawdza zmiany. Emisję odcinków bierze z AniList.
- **Bezpieczeństwo:** „+1” wykonuje ten sam kod co na stronie (`extension/core.js` buduje się z `js/util.js`, `js/db.js`, `js/library.js` i `js/cloud.js`). Zapis przechodzi tylko wtedy, gdy lista w chmurze nie zmieniła się od odczytu. W przeciwnym razie rozszerzenie czyta ją ponownie i powtarza zmianę. Odcinek zaznaczony już na innym urządzeniu nie liczy się drugi raz. Bez internetu zmiana czeka i zapisuje się później. Rozszerzenie nie dodaje ani nie usuwa tytułów i nie tworzy listy w pustej chmurze.
- **Logowanie wymaga jednorazowego wpisu** w Google Cloud Console (projekt `disboard-63851` → APIs & Services → Credentials → „Web client (auto created by Google Service)”). W „Authorized redirect URIs” musi być `https://fbhamioghmkijpokplfnaebijcplacho.chromiumapp.org/`. Numer rozszerzenia jest stały dzięki polu `key` w `extension/manifest.json`.
- **Po zmianie plików strony** uruchom `node tools/build-extension.mjs`, potem w `brave://extensions` kliknij „Odśwież” przy Disboard. Test `tests/extension.test.mjs` pilnuje, żeby `core.js` był aktualny.

## Uzupełnianie listy o anime obejrzane dawniej

- **Tryb uzupełniania** (*Ustawienia i kopie* albo skrót **Alt+U** na każdej stronie). Gdy jest włączony, odcinki, ukończenia i rewatche zapisują się bez daty, a „+” na okładkach dodaje tytuł od razu jako „Obejrzane”. U góry widać złotą pigułkę: kliknięcie jej albo ponowne Alt+U wyłącza tryb.
- **Przenieś obejrzenia do przeszłości** (*Ustawienia i kopie*). Wybierasz w kalendarzu zakres „od–do” albo skrót (Dziś, Ostatnie 7 dni, Od początku) i odznaczasz anime, które naprawdę oglądałeś w tym czasie. Odcinki z tego zakresu tracą datę: znikają z wykresów miesięcznych i z „ostatnio obejrzanych”, ale nadal liczą się do łącznego czasu, liczby odcinków i rewatchy. Statusy, postęp, oceny i notatki zostają bez zmian, a obejrzenia z ręcznie wpisaną datą nie są ruszane. Ostatnie przeniesienie można cofnąć, także po przeładowaniu strony.

## Szukanie bez klikania

Na komputerze wystarczy zacząć pisać tytuł na dowolnej stronie: aplikacja sama przeniesie Cię do wyszukiwarki z wpisanymi literami, nawet przy szybkim pisaniu. Jeśli pole wyszukiwania nie jest aktywne (np. po dodaniu anime z wyników), nowe pisanie zaczyna wyszukiwanie od zera. Klawisz „/” otwiera pustą wyszukiwarkę. Lupa dalej działa. Pisanie w innych polach, skróty z Ctrl i Alt+U działają po staremu.

## Szukanie czegoś nowego

- **Bez tytułów z Twojej listy.** Kiedy przeglądasz bez wpisanego tytułu (same filtry albo sortowanie), wyszukiwarka pomija wszystko, co już masz na liście, w każdym statusie. Dzięki temu „Popularność” i „Ocena AniList” pokazują rzeczy, których jeszcze nie znasz. Szara linijka nad wynikami mówi, ile tytułów pominięto, a „Pokaż je / Ukryj je” to przełącza (zapisuje się w ustawieniach). Po wpisaniu tytułu widać zawsze wszystko.
- **Sortowanie „Ukryte perełki”.** Średnia od 75%, od 2 do 50 tys. widzów w AniList, bez kontynuacji, dodatków, filmów-skrótów serialu i teledysków. Kontynuacje to ok. 4/5 takich wyników w AniList, więc perełki są pobierane porcjami po 50 i dociągane do pełnego rzędu kart. Działa razem z filtrami (np. gatunek albo rok).
- **„Losuj” (kostka obok pola wyszukiwania).** Losuje tytuł spoza Twojej listy z tego, co pasuje do filtrów i sortowania: z pierwszych ok. 240 wyników, z perełek albo, gdy wpisany jest tytuł, z najlepszych trafień. Nie trafia dwa razy z rzędu w to samo.

## Kopiowanie tytułu

Na stronie anime obok tytułu jest prawie niewidoczny przycisk kopiowania. Pojawia się dopiero po najechaniu myszką na tytuł. Na telefonie jest lekko widoczny cały czas, bo tam nie ma najechania. Klik kopiuje tytuł do schowka, a ikona na chwilę zmienia się w ptaszek.

## Własne linki

Plik `js/my-links.js` to miejsce na Twoje własne linki. Wpisujesz je w tablicę `MY_LINKS` jako nazwę i adres ze wstawkami (`{tytul}`, `{romaji}`, `{angielski}`, `{natywny}`, `{rok}`, `{anilist}`, `{mal}`, `{odcinek}`) albo jako własną funkcję, która zwraca adres. Przykłady i opis są na górze pliku.

- Link bez `{odcinek}` pojawia się na stronie anime w ramce „Linki”.
- Link z `{odcinek}` (albo z funkcją `episode`) pojawia się przy każdym odcinku na liście odcinków.
- Linki otwierają się w nowej karcie. Adresy inne niż http/https są pomijane, a link z pustą wstawką (np. anime bez numeru MAL) się nie pokazuje.
- Repozytorium jest publiczne, więc wpisane tu linki widać na GitHubie.

## Szybkie dodawanie z kart

- **Klik w „+”** na okładce dodaje do Planuję, a w trybie uzupełniania do Obejrzanych.
- **Najechanie myszką na „+”** otwiera po chwili menu statusów: Planuję, Oglądam, Obejrzane, Wstrzymane, Porzucone. Na telefonie menu otwiera przytrzymanie plusa.
- **„Oglądam”** pyta o numer odcinka. Wpisz go i zatwierdź Enterem albo pomiń.
- **Klawiatura:** w otwartym menu klawisze 1–5 wybierają status, Esc zamyka, a strzałka w dół na „+” otwiera menu.
- **Odznaka statusu** na dodanej karcie otwiera to samo menu: zmienisz status albo usuniesz tytuł z listy, bez wchodzenia na stronę anime.

## Skaner kadrów (trace.moe)

Zakładka *Skaner kadrów* rozpoznaje anime ze zrzutu ekranu: podaje serię, odcinek i minutę. Obrazek wybierasz kliknięciem, przeciągasz, wklejasz Ctrl+V albo podajesz link. Wynik dodasz od razu na listę: przyciskiem z menu statusów albo „Oglądam od odc. N”, który ustawia postęp na poprzedni odcinek.

- **Limit:** bez konta trace.moe pozwala na około 100 wyszukiwań w oknie 24 godzin, liczonych dla Twojego adresu IP. Licznik w skanerze pokazuje, ile zostało, ile wykorzystałeś dziś i kiedy odnowi się najstarsze wyszukiwanie.
- **Historia:** ostatnie 12 skanów zapisuje się w przeglądarce. Ponowne otwarcie wyniku nie zużywa limitu.
- **Wiarygodność:** poniżej 90% podobieństwa wynik zwykle jest błędny. Najlepiej działają kadry bez napisów, logo i czarnych pasów.

## Quiz openingów

Zakładka *Quiz openingów* (na razie tylko w bocznym menu na komputerze). Słuchasz 10 sekund openingu i wpisujesz anime. Gra nie ma końca: liczy się seria trafień z rzędu, a pierwsza pomyłka kończy podejście.

- **Poziomy** według popularności w AniList: *Łatwy* (300 najpopularniejszych anime, OP1 i OP2), *Średni* (1000, do OP4), *Trudny* (2500, wszystkie OP), *Otaku* (cała baza) i *Moja lista* (anime z Twojej listy poza „Planuję”). Rekord każdego poziomu liczy się osobno.
- **Odpowiedź:** wpisujesz tytuł (angielski, romaji, japoński albo synonim) i wybierasz anime z podpowiedzi. Liczy się dokładny sezon. Sezon z kilkoma openingami ma na liście znaczek „2 OP”, „3 OP” itd. i trzeba wtedy wybrać numer (klawisze 1–9 albo strzałki). Ten sam opening w innym wpisie, np. w drugiej części sezonu, też się liczy.
- **Podpowiedzi:** 3 na całe podejście i jedna więcej co 10 trafień z rzędu. Przy jednym pytaniu odsłaniasz kolejno: format, sezon, liczbę openingów i gatunki; czy masz to anime na liście (status i ocena); maskę tytułu („N_ G___ N_ L___”).
- **Skróty:** Enter wybiera podpowiedź i zatwierdza, Alt+H daje podpowiedź, Alt+R odtwarza fragment jeszcze raz. Pisanie poza polem trafia do pola odpowiedzi.
- Po odpowiedzi i po „Nie wiem” muzyka zawsze cichnie, także w trakcie fragmentu. Widać tytuł piosenki i wykonawcę, możesz obejrzeć opening i dodać anime na listę.
- Opening, który się nie wczyta, przepada bez utraty serii. Wyjście z zakładki w trakcie podejścia zapisuje serię bez pomyłki.
- Rekordy, ostatnie podejścia i najczęstsze pomyłki zapisują się na liście (`S.meta.quiz`), więc przechodzą między urządzeniami razem z kontem.

**Baza openingów.** `tools/build-themes.mjs` pobiera openingi z AnimeThemes.moe (przez GraphQL, bo ich REST API bywa wyłączone), a z AniList popularność, okładki, tytuły i gatunki. Wynik zapisuje w `data/themes.json` (ok. 4200 anime, 5300 openingów, bez pozycji 18+). Workflow `.github/workflows/themes.yml` odświeża bazę w każdy poniedziałek. Ręcznie: *Actions → Baza openingów → Run workflow* albo `node tools/build-themes.mjs` (ok. 5 minut). Nagrania gra prosto z serwera AnimeThemes. Testy: `tests/quiz.test.mjs`.

## Tłumacz wiadomości NGNL

Japońskie nagłówki w centrum NGNL tłumaczą się same na angielski, a oryginał zostaje pod spodem. Przy każdej japońskiej wiadomości jest link „Czytaj artykuł po angielsku” przez Google Tłumacza.

- **W Chrome 138+ na komputerze** tłumaczy wbudowany tłumacz przeglądarki: lokalnie i bez limitu. Model pobiera się raz, po kliknięciu „Włącz tłumacza Chrome”.
- **W innych przeglądarkach** tłumaczy MyMemory, około 5000 znaków dziennie. Każdy nagłówek tłumaczy się tylko raz, bo wynik zostaje w pamięci.
- Tłumacza wyłączysz w *Ustawienia i kopie → Wyświetlanie*.

## Sortowanie i filtrowanie listy

- **25 sposobów sortowania** w trzech grupach. *Twoje dane:* ostatnio zmieniane, ostatnio oglądane, daty dodania, rozpoczęcia i ukończenia, ocena, ocena kontra AniList, postęp, zostało odcinków, czas oglądania, liczba obejrzeń. *Oceny w kategoriach:* fabuła, postacie, animacja, muzyka, frajda. *Dane anime:* tytuł, data premiery, średnia i popularność na AniList, liczba odcinków, długość całej serii, format, status emisji, najbliższy odcinek.
- **Przycisk kierunku** obok sortowania odwraca kolejność, a jego podpis mówi, co jest na górze (np. „Najnowsze” albo „Najkrótsze”).
- **Wartość sortowania na karcie**: przy sortowaniu po premierze widzisz „Wiosna 2014”, po średniej „AniList 7,7”. Pozycje bez danej wartości lądują na końcu, a podsumowanie nad listą mówi, ile ich jest.
- **Każda zakładka pamięta własne sortowanie.** Na start: Oglądam po ostatnio oglądanych, Planuję po dacie dodania, Obejrzane po dacie ukończenia, Ulubione po ocenie.
- **Filtr** obok wyszukiwania: gatunki z AniList, format (TV, film, OVA…) i Twoje własne tagi, z liczbą tytułów w bieżącej zakładce.

## Radar kontynuacji

Zakładka **Kontynuacje** w *Mojej liście* pilnuje kontynuacji anime ze statusem Obejrzane i Oglądam. Raz dziennie sprawdza relacje w AniList i pokazuje następny krok w każdej serii, którego nie masz jeszcze na liście. Są trzy grupy: *Już wyszło*, *W emisji* (z odliczaniem) i *Zapowiedziane* (z datą).

- To osobna lista. Nie liczy się do „Wszystkie”, statystyk ani czasu. Tytuł trafia na listę dopiero po kliknięciu „+”.
- Domyślnie widać sezony i filmy. OVA, specjale i historie poboczne włączysz przełącznikiem.
- „Nie interesuje mnie” chowa pozycję, a schowane da się przywrócić na dole.
- Nowa zapowiedź, data premiery albo start emisji kontynuacji dają powiadomienie (rodzaj „Kontynuacja” w Ustawieniach). Pierwszy skan niczego nie ogłasza.
- Na stronie głównej jest kafelek radaru z liczbą nowych pozycji.

## Odcinki, fillery i wybrane odcinki

Strona anime ma zwiniętą sekcję **Odcinki**: mapę serii (fabuła, filler, recap, a obejrzane podświetlone) i skrót typu „220 odcinków · 91 fillerów”. Po rozwinięciu:

- Odcinki są po 50 na stronę, na telefonie po 25. Otwiera się strona z Twoim następnym odcinkiem. Są filtry i pole „idź do odcinka”.
- Każdy odcinek ma kadr, tytuł, datę emisji i ocenę z MAL (1–5) oraz plakietki FILLER i RECAP.
- **Zaznaczanie dowolnych odcinków:** ptaszek, Shift+klik na zakres albo pole „od–do”. Obejrzenie może mieć np. tylko odcinki 272–291. Czas i statystyki liczą wtedy tylko zaznaczone. Domyślnie zapisują się bez daty, a przełącznik „z dzisiejszą datą” to zmienia.
- **Powtórki odcinków** (bez zaczynania rewatcha). Przycisk ↻ przy obejrzanym odcinku dolicza jedno obejrzenie z dzisiejszą datą, a obok widać, ile razy go widziałeś (razem z rewatchami). Kliknięty licznik rozwija − / +: tak dopisujesz dawne obejrzenia, bez daty. Kilka odcinków naraz dopiszesz polem „od–do” i przyciskiem „Powtórka dziś” albo w panelu anime: *Powtórz odcinek* → `5-8, 12` → Enter. Status, postęp i liczba rewatchy zostają bez zmian, rośnie czas oglądania i liczba odcinków. Każde dopisanie można cofnąć z dymka. Filtr „Powtarzane” pokazuje odcinki widziane więcej niż raz. W trybie uzupełniania powtórki zapisują się bez daty. Eksport do MyAnimeList ich nie zawiera, bo MAL nie zna powtórek pojedynczych odcinków.
- Dane: kadry, tytuły i daty z ani.zip (TheTVDB) i AniList, fillery, recapy i oceny odcinków z MyAnimeList (własna baza, niżej). Oznaczenia fillerów wpisują użytkownicy MAL.

**Baza fillerów.** Jikan przestał odpowiadać, więc fillery zbieramy sami. Workflow `.github/workflows/fillers.yml` co półtorej godziny (dwa harmonogramy, bo GitHub często pomija zaplanowane przebiegi) uruchamia `tools/build-fillers.mjs`: bierze z AniList wszystkie serie (TV, ONA, OVA, SPECIAL) od 20 odcinków i trwające, a po nich krótsze, od 2 do 19 odcinków, o popularności powyżej 2000 (oceny odcinków na stronie anime; listę serii trzyma dobę w `data/fillers-targets.json`). Potem czyta ich strony odcinków na MyAnimeList (jedno zapytanie na 1,5 s, najwyżej 20 minut na przebieg) i zapisuje `data/fillers.json` (fillery i recapy w zakresach) oraz `data/eps/NN.json` (oceny odcinków, NN = numer MAL % 100). Najpierw idą nowe długie serie, od najpopularniejszych, potem trwające (co tydzień ostatnia strona), nowe krótkie i najdawniej sprawdzane (zakończone co 90 dni, krótkie co 180). Strona, statystyki, pomijanie (Alt+P) i rozszerzenie czytają tę bazę, a Jikan pytają tylko o serie, których w niej nie ma. Ręcznie: *Actions → Baza fillerów → Run workflow* albo `node tools/build-fillers.mjs --minutes=20` (`--only=21,1735` sprawdza wybrane serie).

**Pomijanie fillerów** (Ustawienia albo **Alt+P**): plusik przeskakuje fillery i recapy, a pominięte odcinki nie liczą się do czasu. Dojście do ostatniego odcinka kończy serię, nawet z pominiętymi fillerami. W statystykach dla nerda sekcja **Fillery** pokazuje obejrzane fillery, czas na nie, recapy, najbardziej fillerową serię i czas zaoszczędzony dzięki pomijaniu.

## Kolejność oglądania serii

Na stronie anime, w miejscu dawnej sekcji „Powiązane”, jest cała seria w kolejności premier. Aplikacja idzie po relacjach AniList w głąb (prequel prequela, sequel sequela, historie poboczne), zwykle w 2–4 zapytaniach, i trzyma wynik 7 dni.

- **Sezony i filmy** są ponumerowane, a OVA i specjale wiszą pod sezonem, po którym wyszły.
- Przy każdej pozycji jest **Twój status** (klik otwiera menu statusów) albo **„+”**. Otwarte anime ma znacznik „tu jesteś”.
- **Na górze:** ile z serii już obejrzałeś, ile czasu zostało i przycisk „Dodaj brakujące do Planuję” z możliwością cofnięcia.
- **Wersje alternatywne, spin-offy, manga i light novel** są osobno pod spodem.
- To kolejność premier, nie chronologia fabuły. Gdy prequel wyszedł później (jak film Zero), pozycja ma dopisek „fabularnie dzieje się przed…”.

## Oś czasu No Game No Life

Na dole centrum NGNL jest oś czasu całej serii: 13 tomów light novel, manga (Mashiro Hiiragi i „Eastern Union”), spin-offy „Desu!” i „Practical War Game”, 12 odcinków i 6 mini OVA, film Zero, doujinshi autora „No Work No Life” oraz ważne zapowiedzi i wydania Blu-ray. Daty są japońskie, przy tomach także angielskie, a każda pozycja ma link do źródła. Dane sprawdziłem 30 września 2026. Zapowiedź 2. sezonu dopisze się sama z AniList, a Twoje obejrzenia z datą pojawiają się na osi jako „Ty”.

**Krótki adres:** strona anime No Game No Life to `#/anime/1` (np. https://sznaga1.github.io/disboard/#/anime/1). Numer w adresie anime to zwykle numer AniList, ale „1” jest zarezerwowane dla NGNL (w AniList: 19815), a Cowboy Bebop, który w AniList ma numer 1, otwiera się pod `#/anime/2`. Zmienia się tylko adres: na liście, w kopiach i w chmurze zostają prawdziwe numery AniList. Stary adres `#/anime/19815` dalej działa i sam zamienia się na `#/anime/1`. Kod: `animeHref` w `js/util.js`.

## Centrum Lulu (League of Legends)

Zakładka *Lulu* w menu po lewej. Pokazuje się tylko tam: nic nie trafia na stronę główną ani do powiadomień.

- **Nowości**: co jest na PBE (serwer testowy, zwykle 2–3 tygodnie przed premierą) i co weszło do gry w ostatnich 30 dniach: skiny, chromy, ikony, totemy i emotki. Do tego ostatnie fragmenty notatek do patchy, w których pada imię Lulu, i wiadomości.
- **Skiny i chromy**: wszystkie skiny z linią, rzadkością i opisem. Kliknięcie obrazka otwiera pełną grafikę, a kółko koloru otwiera chromę.
- **Emotki**: wszystkie emotki z gry (ok. 2450). **Kliknięcie ukrywa emotkę**, w widoku „Ukryte” kliknięcie ją przywraca. Jest wyszukiwarka, „Ukryj pokazane” (np. wszystko poza wynikami wyszukiwania), „Cofnij” i Ctrl+Z. Nowe emotki zawsze się pokazują, nawet gdy resztę ukryjesz. Emotki przypisane do Lulu w grze mają fioletową ramkę. Wybór zapisuje się z listą (`settings.lulu.hidden`), więc synchronizuje się i trafia do kopii.
- **Ikony i totemy**: wszystkie z Lulu w nazwie lub opisie.
- **Patche i wiadomości**: fragmenty o Lulu z 12 ostatnich notatek do patchy (zmiany balansu, poprawki błędów, zapowiedzi skinów) oraz artykuły z Lulu w tytule.

Dane zbiera workflow `.github/workflows/lulu-feed.yml` co 6 godzin (`tools/build-lulu.mjs` → `data/lulu.json`). Źródła: CommunityDragon (serwer główny i PBE), leagueoflegends.com i Google News. Skrypt zapamiętuje, kiedy pierwszy raz zobaczył każdą rzecz, i robi commit tylko wtedy, gdy coś się zmieniło. Ręcznie: *Actions → Centrum Lulu → Run workflow* albo `node tools/build-lulu.mjs`.

## Oceny szczegółowe

Na stronie anime przycisk *Oceń szczegółowo* otwiera pięć suwaków: fabuła, postacie, animacja, muzyka i dźwięk, frajda (0,5–10). Ocena ogólna liczy się sama jako średnia ocenionych kategorii. Możesz ją też wybrać ręcznie: wtedy aplikacja pokazuje obok średnią kategorii i przycisk *Licz ze średniej*.

Pod suwakami jest porównanie z AniList: średnia społeczności, różnica względem Twojej oceny, rozkład głosów z zaznaczonym Twoim przedziałem i odsetek głosów niższych od Twojego. Kategorie trafiają do eksportu CSV jako kolumny „Ocena: Fabuła” i dalej, a CSV z tymi kolumnami da się zaimportować.

## Postacie, seiyū i twórcy

Strona anime ma sekcję *Postacie i obsada*: postacie z japońskimi aktorami głosowymi i zakładkę z twórcami. Serduszko przy postaci dodaje ją do ulubionych. Kliknięcie aktora albo twórcy otwiera jego stronę: dane z AniList, anime z Twojej listy, w których występuje, i wszystkie role w anime z szybkim dodawaniem.

## Statystyki dla nerda

*Statystyki → Dla nerda* (aplikacja pamięta ostatnią zakładkę). Każdy kafelek ma „?”, które mówi, jak liczba powstała.

- **Rytm:** kalendarz oglądania z 53 tygodni, pora doby, dni tygodnia, maratony, serie dni z rzędu, rekordowy dzień. Liczą się tylko odcinki oznaczane na bieżąco: hurtowe „Obejrzane” i obejrzenia dopisane wstecz nie mówią, kiedy oglądałeś.
- **Biblioteka:** formaty, lata premier, długość serii, gatunki (także te jeszcze nieruszone), studia, źródła, tagi, indeks hipstera i miejsca w rankingach AniList.
- **Ludzie:** ulubiony seiyū, najczęstsze głosy, reżyserzy, autorzy, scenarzyści, projektanci postaci, kompozytorzy i ulubione postacie.
- **Oceny:** rozkład, średnia, rozrzut, Ty kontra AniList, zgodność gustu (korelacja), percentyl społeczności, średnie i najlepsze tytuły w kategoriach.
- **Nawyki, Przeliczniki, Kącik NGNL:** czas ukończenia, porzucanie, prognoza Planuję, rewatche, Twój czas w obejrzeniach NGNL i lotach do Tokio, a na górze ciekawostka dnia z przyciskiem *Losuj*.

Obsadę, twórców, studia, tagi i rankingi aplikacja pobiera z AniList w tle przy pierwszym wejściu, po kilka tytułów na zapytanie, i trzyma je 30 dni. Przy długiej liście zajmuje to chwilę, a pasek na górze pokazuje postęp.

## Twój rok w anime

*Statystyki → Twój rok* podsumowuje jeden rok (przełącznik lat na górze): godziny i odcinki z porównaniem do poprzedniego roku, tytuły (w tym nowe), ukończenia i rewatche, najdłuższą serię dni z rzędu, rekordowy miesiąc i dzień, ulubiony dzień tygodnia, najwyżej ocenione ukończone anime, top anime, gatunki i studia. Na dole jest karta 1080×1350 do zapisania jako obrazek PNG albo skopiowania. Od grudnia do połowy stycznia na stronie głównej pojawia się zaproszenie, a do 15 stycznia domyślnie pokazuje się jeszcze poprzedni rok.

Czas liczy się z odcinków z datą w danym roku, tak jak wykres „Czas oglądania rocznie”. Serie dni, rekordowy dzień i dzień tygodnia biorą tylko odcinki oznaczane na bieżąco, jak w „Dla nerda”. Studia pochodzą z tych samych danych AniList co w „Dla nerda”. Kod: `js/year.js`.

## Wygląd i bajery

W *Ustawienia i kopie → Wygląd i bajery* wybierasz jeden z sześciu ciemnych motywów:
- **Disboard** (domyślny): róż i turkus nieba nad planszą;
- **Ex Machina**: chłodny granat z siatką obwodów;
- **Flügel**: śliwka ze złotą aureolą;
- **Werebeast**: ciepły brąz i bursztyn Wschodniej Unii;
- **Zero**: popiół, a okładki odzyskują kolor dopiero pod kursorem;
- **OLED**: czysta czerń.

Motywy nawiązują do ras i świata, nie do konkretnych postaci. Kolory statusów i wykresów są wspólne dla wszystkich motywów.

Niezależnie od motywu można wybrać **akcent** (kolor przycisków i pasków) w kolorach postaci: Sora (złoto), Shiro (mieniący się opal), Corone (malina), Schwi (rubin), Jibril (róż), Izuna (bursztyn), Steph (czerwień), Kurami (fiolet) albo własny kolor.

**Bajery** to eksperymentalny pakiet animacji i efektów (domyślnie wyłączony). Jeden przełącznik włącza całość, a pod nim każdy efekt da się wyłączyć osobno. Skrót **Alt+B** na każdej stronie pozwala szybko porównać wygląd z efektami i bez nich. Efekty wyzwalane zdarzeniem (ukończenie serii, ocena 10, intro, easter eggi) mają w ustawieniach przycisk „Pokaż”. Gdy system prosi o ograniczenie animacji, efekty ruchu się wyłączają; da się to obejść zaznaczeniem pod przełącznikiem.

Efekty w grupach:
- **Przejścia:** płynne przejścia między stronami (View Transitions), przelot okładki z karty na stronę anime, kołowa zmiana motywu, wjazd przy przewijaniu, tytuły dekodowane z katakany.
- **Kolor:** strona anime i jej przyciski w kolorze okładki, poświata okładek, zorza w tle, ziarno filmowe.
- **Karty:** przechył 3D, holograficzna folia na ulubionych, błysk, reflektor pod kursorem.
- **Reakcje:** figury szachowe przy ukończeniu (większy pokaz przy 1., 10., 25., 50., 100.), gwiazdy przy ocenie 10, licznik „+1” jak odometr, odliczane liczby w statystykach, fala po kliknięciu.
- **Nawigacja:** pasek przewinięcia, paralaksa banera, przesuwany wskaźnik zakładek, żywe logo.
- **NGNL:** pierścień przy liczniku S2, intro raz dziennie, easter eggi, własny kursor.

Wszystko jest w `js/fx.js`, `css/fx.css` i `css/themes.css`, więc efekt, który się nie przyjmie, usuwa się bez ruszania reszty aplikacji.

## Treści 18+

Wyszukiwarka domyślnie pokazuje też anime oznaczone w AniList jako 18+, z odznaką „18+” na okładce. Takie pozycje liczą się normalnie na liście i w statystykach, ale premiery, harmonogram, zapowiedzi, „Do nadrobienia” i powiadomienia zawsze je pomijają. Wyłączysz to w *Ustawienia i kopie → Wyświetlanie*.

## Skąd pochodzą dane

| Funkcja | Źródło | Uwagi |
|---|---|---|
| Wyszukiwarka, szczegóły, okładki, odcinki, długość odcinka, relacje, studia | AniList GraphQL | szuka po tytułach angielskich, japońskich, romaji i synonimach |
| Postacie, aktorzy głosowi, twórcy, rankingi, rozkład ocen | AniList GraphQL | strona anime, strona osoby i statystyki dla nerda |
| Kontynuacje (radar), kolejność oglądania | AniList GraphQL (relacje) | radar raz dziennie, kolejność z pamięcią na 7 dni |
| Kadry, tytuły i daty odcinków | ani.zip (dane TheTVDB), AniList | bez klucza; gdy nie odpowiada, zostają tytuły i daty z MAL |
| Fillery, recapy i oceny odcinków | MyAnimeList (strony odcinków) przez `data/fillers.json` i `data/eps/` | co ~1,5 h z GitHub Actions; Jikan tylko dla serii spoza bazy |
| Producenci, licencjodawcy, godzina emisji w Japonii | MyAnimeList (Jikan) | uzupełnienie na stronie anime |
| Harmonogram 7 dni, sezony, zapowiedzi | AniList | godziny w Twojej strefie czasowej |
| Newsy NGNL, także japońskie i o merchu | Google News przez rss2json.com | działa od razu, również z dysku; do 10 pozycji na kanał |
| Newsy NGNL: anime, light novel | MyAnimeList (Jikan) | krótkie streszczenie i link do źródła |
| Archiwum newsów z RSS | `data/ngnl-feed.json` z GitHub Actions | opcjonalne; zbiera Google News, Anime News Network i Comic Natalie i trzyma historię do ~13 miesięcy |
| Promo, zwiastuny, grafiki | AniList i MyAnimeList | wideo otwiera się w YouTube |
| Zapowiedź 2. sezonu NGNL | AniList: relacja „sequel” i nowe wpisy serii | licznik sam przełączy się na „Zapowiedziano!” |
| Lulu: skiny, chromy, ikony, totemy, emotki | CommunityDragon (serwer główny i PBE) przez `data/lulu.json` | co 6 godzin z GitHub Actions; obrazki prosto z CommunityDragon |
| Lulu w notatkach do patchy i wiadomości | leagueoflegends.com i Google News | fragmenty, w których pada imię Lulu, z linkiem do oryginału |

Dane odświeżają się same. Emitowane i zapowiedziane tytuły z listy aktualizują się co 45 minut, reszta raz w tygodniu, a newsy NGNL co 3 godziny, gdy aplikacja jest otwarta.

---

## Ograniczenia

- **Gdy coś się wysypie.** Pojawia się dymek „Coś poszło nie tak” z przyciskiem *Pokaż*. W *Ustawienia i kopie → Dziennik błędów* widać ostatnie 50 błędów (także komunikaty o błędach z dymków), a *Kopiuj raport* kopiuje je razem z wersją przeglądarki i sposobem zapisu, do wklejenia w rozmowie z Claude. Raport nie zawiera e-maila ani notatek z listy. Dziennik leży osobno w localStorage tej przeglądarki: nie trafia do kopii ani do synchronizacji. Kod: `js/errlog.js`.
- **Gdy AniList ma awarię.** Na górze pojawia się baner z opisem błędu, a aplikacja pokazuje zapisane dane. Najpierw próbuje lżejszej wersji zapytania, a wyszukiwarka przełącza się na wyniki z MyAnimeList. W *Ustawienia i kopie → Test połączenia* sprawdzisz, które zapytania przechodzą, i skopiujesz wynik.
- **Limit AniList.** API działa obecnie w trybie ograniczonym do 30 zapytań na minutę. Aplikacja grupuje zapytania, trzyma wyniki w pamięci podręcznej i sama ponawia po przekroczeniu limitu. Przy bardzo szybkim klikaniu możesz zobaczyć komunikat o chwilowym ograniczeniu.
- **Powiadomienia** strona wykrywa, gdy jest otwarta, także na karcie w tle. Otwarcie dzwonka oznacza je jako przeczytane. Przy zamkniętej stronie nowe odcinki zgłasza rozszerzenie (przeglądarka musi działać). Na telefonie przy zamkniętej aplikacji wymagałoby to serwera push, a tego ten projekt celowo nie ma.
- **Jikan (MyAnimeList) bywa przeciążony.** Newsy, wideo i grafiki z MyAnimeList Jikan pobiera na bieżąco i czasem odpowiada błędem 504. Wtedy wiadomości przychodzą z Google News, a aplikacja sama ponawia Jikan co 3 minuty.
- **Merch.** Żaden sklep nie udostępnia publicznego API z produktami NGNL. Sekcja merchu pokazuje więc ogłoszenia wykryte w newsach i RSS oraz linki do wyszukiwania w sklepach (Allegro, AmiAmi, eBay, Yen Press). Aplikacja nie wymyśla produktów ani cen: gdy źródło nie podaje ceny, widzisz „brak w źródle”.
- **Kategorie newsów** (merch, Blu-ray, light novel, wydarzenia) przypisuje automat na podstawie słów kluczowych, więc zdarzają się pomyłki.
- **Synchronizacja telefon ↔ komputer** wymagałaby backendu. Najprostsza darmowa opcja na przyszłość to Supabase albo Firebase z logowaniem. Na razie służy do tego eksport i import JSON.
- GitHub wyłącza zaplanowane workflow w repozytoriach bez aktywności przez 60 dni. Commity samego feedu zwykle to wystarczają, ale jeśli feed przestanie się aktualizować, uruchom go ręcznie w zakładce *Actions*.

---

## „Twój ruch” na stronie głównej

Na górze strony głównej jest jedna seria z „Oglądam”, którą warto teraz włączyć, z powodem i przyciskiem „Obejrzałem odcinek”. Wybiera ją `js/next-move.js`, lokalnie, z listy i historii. Każda seria dostaje punkty:

| Co | Punkty |
|---|---|
| 1–3 nowe odcinki emitowanej serii | +32 |
| zakończona seria, do końca najwyżej 3 odcinki (dalej: mniej, zależnie od postępu) | do +28 |
| Twoje klimaty: gatunki częstsze wśród ulubionych, ocenionych na 8+ i oglądanych ponownie niż na całej liście | do +30 |
| Twoja ocena, a gdy jej nie ma, średnia z AniList | do +24 |
| przerwa 10–60 dni | +12 |
| oglądane w ostatnich 2 dniach / 6 dniach | −30 / −12 |
| rewatch; ponad 60 odcinków zaległości | po −14 |
| los, zmienia się raz dziennie | do +14 |

Pomijane są serie bez kolejnego wyemitowanego odcinka i pozycje 18+. Po „+1” seria zostaje na ekranie do wyjścia ze strony głównej. „Inny ruch” pokazuje następną, a pominięta wraca jutro (zapis tylko w tej przeglądarce).

Postęp pokazuje tor z pionkiem: jedno pole to jeden odcinek, w długich seriach kilka. Turkusowe pola to nowe odcinki.

Na telefonie „Oglądam” i premiery to rzędy przewijane palcem. „Ostatnio obejrzane odcinki” pokazują jeden wiersz na serię; dokładny zapis dzień po dniu jest w Historii.

## W planach: podpowiedzi oglądania

Pomysł z 18.11.2026, jeszcze niezrobiony. Aplikacja, na podstawie tego, co klikasz, delikatnie podpowiada, co dalej oglądać.

**Na czym się opiera (już jest w kodzie):** historia z datą każdego obejrzanego odcinka (`S.history`), statusy i postęp wpisów, radar kontynuacji (`js/radar.js`) oraz rekomendacje AniList (jedno dodatkowe zapytanie tym samym kanałem co reszta).

**Rodzaje podpowiedzi:**

1. **Długa przerwa:** anime ma status „Oglądam”, a ostatni odcinek był ponad 14 dni temu. Przykład: „Magi: zatrzymałeś się na odc. 12, 3 tygodnie temu. Wracasz?” z przyciskiem „+1 odcinek”.
2. **Niedokończone:** przerwa dłuższa niż ok. 2 miesiące albo status „Wstrzymane”. Podpowiedź: dokończyć, czy oznaczyć jako porzucone.
3. **Podobne:** po skończeniu serii albo wysokiej ocenie 2–3 tytuły z rekomendacji AniList, których nie ma na liście. Wyżej idą te z gatunków, które najczęściej oglądasz i najwyżej oceniasz.
4. **Kontynuacje:** z istniejącego radaru, bez dublowania.

**Zasady:**

- najwyżej 2–3 podpowiedzi naraz;
- żadnych powiadomień w dzwonku;
- przy każdej podpowiedzi przyciski „Nie teraz” (wraca za tydzień) i „Nie pokazuj tego więcej”;
- wszystko liczone lokalnie, bez AI i bez serwera.

**Dane:** istniejąca lista się nie zmienia. Dochodzi tylko jedno nowe pole, w którym zapisane są „nie teraz” i „ukryj”, synchronizowane przez Firebase jak reszta. Bez migracji.

**Zakres:** nowy plik `js/hints.js` (ok. 250–350 linii), miejsce wyświetlania i testy.

**Do ustalenia przed startem:**

- Gdzie pokazywać: (A) mała sekcja „Podpowiedzi” na stronie głównej pod „Oglądam”, widoczna tylko wtedy, gdy jest coś do pokazania, albo (B) osobna zakładka w bocznym menu.
- Czy progi pasują: 14 dni na przerwę, ok. 2 miesiące na niedokończone.

## Struktura projektu

```
index.html               szkielet aplikacji
css/app.css              wygląd (ciemny motyw)
css/themes.css           motywy: Ex Machina, Flügel, Werebeast, Zero, OLED
css/fx.css               bajery (efekty za przełącznikiem) i karta „Wygląd” w ustawieniach
js/util.js               formatowanie PL (odmiana, czas, daty), ikony
js/errlog.js             dziennik błędów i raport do skopiowania
js/db.js                 zapis listy (IndexedDB), kopie zapasowe, pamięć podręczna
js/api.js                AniList, Jikan, feed; limity i tryb offline
js/library.js            tracker: statusy, odcinki, rewatche, czas, powiadomienia
js/ngnl.js               centrum No Game No Life
js/io.js                 import i eksport JSON, CSV, XML (MAL)
js/charts.js             wykresy statystyk (w tym kalendarz oglądania)
js/extras.js             dane do statystyk dla nerda (obsada, studia, rankingi)
js/nerd.js               statystyki dla nerda
js/year.js               „Twój rok w anime” i karta PNG
js/person.js             strona aktora głosowego albo twórcy
js/ngnl-timeline.js      oś czasu No Game No Life (dane ze źródłami)
js/watch-order.js        kolejność oglądania serii z relacji AniList
js/episodes.js           odcinki: kadry, fillery, zaznaczanie zakresów, skan fillerów
js/radar.js              radar kontynuacji
js/fx.js                 motywy i bajery: przełączniki, przejścia, efekty, easter eggi
js/next-move.js          „Twój ruch”: wybór serii na stronę główną
js/ui.js                 komponenty (karty, sekcje, menu statusów)
js/pages/                ekrany: common.js (wspólne), home, list, search, anime,
                         upcoming, ngnl, lulu, stats (z historią), settings, lightbox
js/app.js                routing, licznik oczekiwania, odświeżanie w tle
sw.js, manifest          instalacja na telefonie i działanie bez sieci
tools/build-feed.mjs     budowanie feedu RSS (Node 20, bez zależności)
tools/build-lulu.mjs     dane centrum Lulu: CommunityDragon, notatki do patchy, Google News
tools/build-fillers.mjs  baza fillerów: strony odcinków MyAnimeList, lista serii z AniList
tools/test-browser.mjs   test w Chrome/Edge: zapis w IndexedDB, karty, wszystkie ekrany
tests/                   testy logiki (node --test)
.github/workflows/       harmonogram feedu w GitHub Actions
data/ngnl-feed.json      feed (na start pusty; wypełnia go workflow)
data/lulu.json           wszystko o Lulu (wypełnia workflow „Centrum Lulu”)
data/fillers.json        fillery i recapy (wypełnia workflow „Baza fillerów”)
data/eps/                oceny odcinków z MyAnimeList, 100 plików po numerze MAL
```

## Testy

Bez instalowania czegokolwiek, wystarczy Node 22+:

```
node --test "tests/*.test.mjs"     # logika: czas, rewatche, zakresy odcinków, łączenie kart, eksport/import, zegar NGNL, rok w anime, dziennik błędów
node tools/test-browser.mjs        # prawdziwa przeglądarka (Chrome albo Edge, bez okna, na czystym profilu)
```

Testy logiki ładują te same pliki z `js/`, których używa aplikacja. Test przeglądarkowy sam uruchamia serwer i przeglądarkę, blokuje sieć do AniList i Jikan i po sobie sprząta. Twojej listy nie dotyka. Po dodaniu nowego pliku JS dopisz go do `index.html` i do listy w `sw.js`; test `tests/files.test.mjs` przypomni, jeśli zapomnisz.

Dane anime pochodzą z [AniList](https://anilist.co) i [MyAnimeList](https://myanimelist.net) (przez [Jikan](https://jikan.moe)). Aplikacja jest do prywatnego, niekomercyjnego użytku.
