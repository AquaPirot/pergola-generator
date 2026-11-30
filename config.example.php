<?php
/* Kopiraj u config.php i upiši prave podatke.
   config.php se NE stavlja na GitHub — sadrži lozinke. */
define('DB_HOST', 'localhost');
define('DB_NAME', 'ime_baze');
define('DB_USER', 'ime_korisnika');
define('DB_PASS', 'lozinka_baze');
define('API_KEY', 'sifra-za-sinhronizaciju');  // istu šifru uneti u aplikaciji (dugme ☁)
define('NOTIFY_EMAIL', 'vas@email.com');       // na ovu adresu stižu mere koje kupci pošalju

/* ── Opciono: ako alat premestite u zaštićen podfolder (npr. /alat/),
   a ponude treba da ostanu javne, otkomentarišite i podesite: ──
define('PONUDE_DIR', dirname(__DIR__) . '/ponude');
define('PONUDE_URL', 'https://pergola.aggroup.rs/ponude');
*/

/* ── Opciono: posle koliko dana se ponuda (link) gasi. Podrazumevano 30.
   Istekla ponuda se zamenjuje kratkom stranicom „ponuda je istekla" sa vašim telefonom.
   0 = ponude se nikad ne brišu. ──
define('PONUDE_DANA', 30);
*/

/* ── Opciono: poruka na Telegram kad kupac otvori ponudu ──
   „👁 064 123 4567 otvorio ponudu (2. put)", od trećeg otvaranja i 🔥.
   1) U Telegramu otvorite @BotFather, pošaljite /newbot i pratite uputstvo.
      Na kraju dobijete TOKEN (npr. 123456789:AAH...). Token nikome ne šaljite.
   2) Otvorite svog novog bota i pošaljite mu bilo šta (npr. „zdravo").
   3) U pregledaču otvorite: https://api.telegram.org/bot<TOKEN>/getUpdates
      i nađite  "chat":{"id":123456789  — taj broj je TG_CHAT.
   4) Dva reda ispod kopirajte u svoj config.php i između navodnika upišite token i broj.
      Dok su prazni, poruke se ne šalju. Važi za ponude napravljene od tada. */
define('TG_TOKEN', '');   // npr. '123456789:AAH...'
define('TG_CHAT',  '');   // npr. '123456789'
