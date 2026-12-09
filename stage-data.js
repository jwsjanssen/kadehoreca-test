/* Stageplan Front Office – FLOATS Hotel (20 weken, 800 uur).
   Bron: "Stageplan Front Office – Hotel Floats" (docx/pdf, okt 2026).
   Alle teksten van het programma staan hier; stage.js maakt er het spel en de controle van.
   Elke taak heeft een vaste id: verander de id niet als er al stagiaires mee werken, anders raakt hun voortgang zoek. */
window.STAGE_DATA = (function () {
  'use strict';

  var WP = {
    'B1-K1.W1': 'Ontvangt de klant/gast',
    'B1-K1.W2': 'Informeert en adviseert de klant/gast',
    'B1-K1.W3': 'Verkoopt en/of verhuurt producten en/of diensten',
    'B1-K1.W4': 'Signaleert en behandelt klachten',
    'B1-K1.W5': 'Onderhoudt in- en/of externe contacten',
    'B1-K1.W6': 'Werft klanten/gasten en opdrachten',
    'B1-K2.W1': 'Stelt informatiemateriaal samen',
    'B1-K2.W2': 'Houdt financiële administratie bij en handelt transacties af',
    'B1-K2.W3': 'Houdt de administratie bij',
    'B1-K2.W4': 'Doet voorstellen voor aftersales of aanpassingen van de dienstverlening',
    'P4-K1.W1': 'Promoot producten en diensten',
    'P4-K1.W2': 'Stelt een passend aanbod op met gerelateerde services en producten',
    'P4-K1.W3': 'Maakt een prijsberekening bij het aanbod',
    'P4-K3.W1': 'Maakt een operationeel plan',
    'P4-K3.W2': 'Maakt een begrotingsvoorstel',
    'P4-K3.W3': 'Bewaakt financiën'
  };

  var FASES = [
    { n: 0, titel: 'Voorbereiding', weken: [0] },
    { n: 1, titel: 'Onboarding', weken: [1, 2, 3, 4] },
    { n: 2, titel: 'Zelfstandig aan de receptie', weken: [5, 6, 7, 8, 9] },
    { n: 3, titel: 'Commercieel en verdieping', weken: [10, 11, 12, 13] },
    { n: 4, titel: 'Verdieping en beheer', weken: [14, 15, 16, 17, 18] },
    { n: 5, titel: 'Afronding', weken: [19, 20] }
  ];

  /* De 8 criteria uit het eindgesprek onboarding; de begeleider geeft er elke week 1–5 sterren op. */
  var CRITERIA = [
    { k: 'gast', t: 'Gastgerichtheid', o: 'Ontvangt gasten vriendelijk, helpt ze echt en informeert over hotel en Rotterdam' },
    { k: 'leer', t: 'Leergierigheid', o: 'Stelt vragen, vraagt om feedback en past die toe' },
    { k: 'comm', t: 'Communicatie', o: 'Helder en vriendelijk aan de receptie, telefoon en e-mail, in Nederlands en Engels' },
    { k: 'nauw', t: 'Nauwkeurigheid', o: 'Verwerkt reserveringen, check-in, check-out en betalingen zorgvuldig in Mews' },
    { k: 'init', t: 'Initiatief', o: 'Ziet zelf wat er moet gebeuren, zoals upselling of de lobby op orde houden' },
    { k: 'samen', t: 'Samenwerken', o: 'Werkt prettig samen en geeft informatie door aan andere afdelingen' },
    { k: 'betr', t: 'Betrouwbaarheid', o: 'Is op tijd, houdt zich aan afspraken en meldt zich tijdig af' },
    { k: 'repr', t: 'Representativiteit', o: 'Verzorgd en professioneel, volgens de kledingrichtlijn' }
  ];

  var STERREN = ['', 'Nog niet', 'Op weg', 'Voldoende', 'Goed', 'Uitstekend'];

  var LEVELS = [
    { xp: 0, t: 'Nieuwkomer' },
    { xp: 200, t: 'Meeloper' },
    { xp: 500, t: 'Piccolo' },
    { xp: 1000, t: 'Telefoontalent' },
    { xp: 1700, t: 'Check-in kampioen' },
    { xp: 2600, t: 'Junior receptionist' },
    { xp: 3700, t: 'Upsell-ster' },
    { xp: 5000, t: 'Receptionist' },
    { xp: 6600, t: 'Front Office Pro' },
    { xp: 8400, t: 'Floats Legende' }
  ];

  var XP = { taak: 20, lijst: 25, challenge: 50, week: 30, cijfer: 10, gesprek: 40, quiz: 30, dienst: 10, wp: 40 };

  /* d = dag (week 1–4), t = titel, x = uitleg. Taken zonder dag zijn gewone missies. */
  var WEKEN = [
    {
      n: 0, fase: 0, titel: 'Voorbereiding vóór dag 1', alleenBg: true,
      doel: 'De praktijkopleider zorgt dat alles klaarstaat, zodat de stagiair direct welkom is.',
      taken: [
        { id: 'v1', t: 'Stageovereenkomst (BPV) getekend', x: 'Door school, hotel en stagiair, uiterlijk 1 week voor aanvang' },
        { id: 'v2', t: 'Leerdoelen en stageboek van school ontvangen', x: 'Met de planning van de stagebezoeken' },
        { id: 'v3', t: 'Rooster voor de eerste vier weken', x: 'Ochtend- en avonddiensten, ook weekend, altijd met een receptionist of supervisor; ontbijtservice 8:00–10:00; school- en terugkomdagen vrij' },
        { id: 'v4', t: 'Account in Mews aangemaakt', x: 'Stagiairrechten, en waar nodig e-mail en Teams' },
        { id: 'v5', t: 'Kledingrichtlijn doorgegeven', x: 'En eventuele werkkleding geregeld' },
        { id: 'v6', t: 'Team en andere afdelingen geïnformeerd', x: 'Receptionisten, de andere supervisor en alle afdelingen weten dat de stagiair komt' },
        { id: 'v7', t: 'Welkomstbericht gestuurd', x: 'Starttijd, adres, wie de stagiair ontvangt en het onboardingprogramma' },
        { id: 'v8', t: 'Documenten klaargelegd', x: "Functieprofiel, SOP's en checklists receptie, SOP reviewbeleid, info hotel en Rotterdam, huisregels, calamiteitenplan" },
        { id: 'v9', t: 'Gesprekken ingepland', x: 'Week 1, 2 en 4, tussentijds (week 10) en eindbeoordeling (week 20)' }
      ]
    },
    {
      n: 1, fase: 1, titel: 'Welkom en meelopen op elke afdeling', wp: ['B1-K1.W5'],
      doel: 'Je kent het hotel, de veiligheidsprocedures en alle afdelingen, en weet hoe die samenwerken met de receptie.',
      tempo: 'Meeloopdagen op momenten dat de afdeling goed aan het werk te zien is.',
      taken: [
        { id: 'w1d1a', d: 'Dag 1', t: 'Welkomstgesprek', x: 'Functieprofiel, verwachtingen, dit stageplan en de leerdoelen van school doornemen; wie is je aanspreekpunt' },
        { id: 'w1d1b', d: 'Dag 1', t: 'Rondleiding en kennismaking', x: 'Receptie, back office, lobby, kamertypes, ontbijtruimte, restaurant, personeelsruimte, kluis, stoppenkasten; collega’s van alle afdelingen' },
        { id: 'w1d1c', d: 'Dag 1', t: 'Huisregels, AVG en inloggegevens', x: 'Mews en andere programma’s, kledingrichtlijn, werktijden, pauzes, ziek- en betermelden, interne telefoonnummers' },
        { id: 'w1d1d', d: 'Dag 1', t: 'Veiligheid en calamiteiten', x: 'Vluchtroutes lopen tot de verzamelplaats, brandmeldpaneel, BHV’ers, brandblussers, AED, EHBO-koffer. Controle: leg de ontruimingsprocedure en de rol van de receptie in eigen woorden uit' },
        { id: 'w1d2', d: 'Dag 2', t: 'Housekeeping en technische dienst', x: 'Kamers schoonmaken met een room attendant; kamerstatussen (clean, dirty, inspected, out of order); defecten melden, onderhoudslijst Jan' },
        { id: 'w1d3', d: 'Dag 3', t: 'Keuken en ontbijt', x: 'Opbouw en service ontbijt, POS-systeem, bonnen, allergenen en dieetwensen, wat de keuken van de receptie nodig heeft' },
        { id: 'w1d4', d: 'Dag 4', t: 'Restaurant Floats', x: 'Ontvangst, bediening, bar en reserveringen (Zenchef); consumpties op de kamerrekening boeken' },
        { id: 'w1d5', d: 'Dag 5', t: 'Front office', x: 'Overdracht en logboek; check-ins en check-outs observeren; keycards; gastinformatie (ontbijt, parking, fietsverhuur, wifi); lost & found' }
      ],
      challenge: 'Je kent de weg, kunt het calamiteitenplan en de rol van de receptie uitleggen en hebt op elke afdeling meegelopen.',
      badge: { i: '🧭', t: 'Kent de weg' }
    },
    {
      n: 2, fase: 1, titel: 'Mews en check-in onder begeleiding', wp: ['B1-K1.W1', 'B1-K1.W2', 'B1-K2.W2', 'B1-K2.W3'],
      doel: 'Je werkt met Mews, beantwoordt telefoon en e-mail volgens de standaard en voert check-in en check-out uit onder begeleiding.',
      tempo: 'De receptionist doet het eerst voor en kijkt daarna mee. Vanaf nu in elke ochtenddienst 8:00–10:00 ontbijtservice.',
      taken: [
        { id: 'w2d1', d: 'Dag 1', t: 'Telefoon, e-mail en Mews', x: 'Overdracht en logboek lezen; telefoon en e-mail volgens de standaard; reserveringen opzoeken, aankomsten en vertrekken; WhatsApp receptie, infomail, Booking, Expedia' },
        { id: 'w2d2', d: 'Dag 2', t: 'Check-in onder begeleiding', x: 'Ontvangst, ID-controle, registratie, betaling, borg en keycard (Hotek); tips over Rotterdam, city map oefenen' },
        { id: 'w2d3', d: 'Dag 3', t: 'Betalingen en kamerrekening', x: 'Betaalterminal; betalingen, VCC’s en borg; consumpties en city tax boeken; check-outs met eindafrekening, parkeersleutels' },
        { id: 'w2d4', d: 'Dag 4', t: 'Check-in en check-out bij drukte', x: 'Onder begeleiding; klachten aanhoren en direct melden; info doorgeven aan housekeeping, keuken, restaurant en TD' },
        { id: 'w2d5', d: 'Dag 5', t: 'Kasopmaak en overdracht', x: 'Meehelpen bij kasopmaak; checklists, daily form, ontbijtlijst en overdrachtsnotities mee invullen' },
        { id: 'w2ook', t: 'Ook deze week', x: 'Kamerstatussen in Mews, airco uitleggen, niet-werkende sleutel, parking en garages, bagage labelen, checkrondes, FO-voorraad, welkomstkaarten, special requests' }
      ],
      challenge: 'Je werkt met Mews, telefoon en e-mail volgens de standaard, en doet check-in en check-out onder begeleiding.',
      badge: { i: '🔑', t: 'Mews-starter' }
    },
    {
      n: 3, fase: 1, titel: 'Gastbeleving, verkoop en host-functie', wp: ['B1-K1.W3', 'P4-K1.W1', 'B1-K1.W4', 'B1-K2.W4'],
      doel: 'Je boekt nieuwe reserveringen volgens de standaard, biedt actief upselling aan, kent de werkwijze voor klachten en reviews en helpt als host in het restaurant.',
      tempo: 'Basistaken steeds zelfstandiger; de receptionist kijkt mee en springt bij.',
      taken: [
        { id: 'w3d1', d: 'Dag 1', t: 'Reserveringen', x: 'Nieuwe reserveringen in Mews via telefoon en e-mail; OTA-kanalen; wijzigingen en annuleringen via receptionist of supervisor; Mews-oefeningen' },
        { id: 'w3d2', d: 'Dag 2', t: 'Upselling', x: 'Upgrade, ontbijt, diner, early check-in, late check-out, love package, parking, fietsen; cross-selling: taxi, Spido, Euromast, souvenirs' },
        { id: 'w3d3', d: 'Dag 3', t: 'Klachten en reviews', x: 'Luisteren, direct melden; meekijken met opvolging in GuestRevu volgens het SOP reviewbeleid' },
        { id: 'w3d4', d: 'Dag 4', t: 'Host-functie restaurant', x: 'Gasten ontvangen en naar tafel begeleiden; drankjes opnemen, maken en brengen; allergenen en Alcoholwet' },
        { id: 'w3d5', d: 'Dag 5', t: 'Andere afdelingen', x: 'Meehelpen bij housekeeping; volledige dienst aan de receptie met een receptionist' }
      ],
      challenge: 'Je boekt zelf reserveringen, biedt upselling aan, weet hoe klachten en reviews worden opgevolgd en kunt als host meehelpen.',
      badge: { i: '💬', t: 'Verkooptalent' }
    },
    {
      n: 4, fase: 1, titel: 'Zelfstandiger werken en eindgesprek onboarding',
      doel: 'Je voert de basistaken uit met een collega als achtervang; in het eindgesprek leggen we je leerdoelen voor de rest van de stage vast.',
      tempo: 'Zelf doen; de receptionist grijpt alleen in als het nodig is.',
      taken: [
        { id: 'w4d1', d: 'Dag 1', t: 'Check-in en check-out met achtervang', x: 'Na goedkeuring van de praktijkopleider zelf; bij afwijkingen in betaling of reservering direct overleggen' },
        { id: 'w4d2', d: 'Dag 2', t: 'Telefoon, e-mail en reserveringen', x: 'Zelf afhandelen; upselling actief aanbieden' },
        { id: 'w4d3', d: 'Dag 3', t: 'Deel van de dienst zelf + zelfevaluatie', x: 'Overdracht en logboek; zelfevaluatie op de 8 criteria' },
        { id: 'w4d4', d: 'Dag 4', t: 'Zelf bij drukte', x: 'Check-ins en -outs met achtervang; kasopmaak zelf voorbereiden' },
        { id: 'w4d5', d: 'Dag 5', t: 'Volledige dienst + eindgesprek', x: 'Volledige dienst met achtervang; eindgesprek met de praktijkopleider' },
        { id: 'w4test', t: 'Testcasussen', x: 'No-show, overboeking, klacht van een gast, walk-in zonder reservering' }
      ],
      challenge: 'Check-in, check-out, telefoon, e-mail en reserveringen met achtervang; leerdoelen voor de rest van de stage vastgelegd.',
      badge: { i: '🎓', t: 'Onboarding voltooid' }
    },
    {
      n: 5, fase: 2, titel: 'Ontvangen en informeren', wp: ['B1-K1.W1', 'B1-K1.W2'],
      doel: 'Je voert de volledige check-in (8 stappen) en check-out (6 stappen) zelfstandig uit, in Nederlands en Engels.',
      taken: [
        { id: 'w5a', t: 'Avonddienst meedraaien (15:00–23:00)', x: 'Check-ins, walk-ins, avondroutines' },
        { id: 'w5b', t: 'Aankomstlijst voorbereiden', x: 'Per reservering naam, nachten, kamertype, betaalstatus en opmerkingen controleren' },
        { id: 'w5c', t: 'Gasten naar de kamer begeleiden', x: 'Faciliteiten benoemen; welkomstdrankje uitleggen' },
        { id: 'w5d', t: 'Walk-in procedure', x: 'Beschikbaarheid, dagprijs, gegevens, borg, check-in' },
        { id: 'w5e', t: 'Persoonlijk contact', x: 'Eerste keer in hotel of stad? Tips geven' }
      ],
      challenge: 'De praktijkopleider ziet 3 check-ins en 3 check-outs zonder ingrijpen.',
      badge: { i: '🛎️', t: 'Gastheer' }
    },
    {
      n: 6, fase: 2, titel: 'Klachten en contacten', wp: ['B1-K1.W4', 'B1-K1.W5'],
      doel: 'Je behandelt klachten en bijzondere situaties zelf tot het punt van doorverwijzen, en onderhoudt contact met afdelingen en partners.',
      taken: [
        { id: 'w6a', t: 'Klachtbehandeling', x: 'Luisteren, begrip tonen, excuses, compensatie in overleg; noteren in logboek en Excel klachten' },
        { id: 'w6b', t: 'No-show procedure', x: 'Overdracht nachtdienst, kanaal controleren (Booking, Expedia, Agoda, website…), betaling, status in extranet en Mews' },
        { id: 'w6c', t: 'Late check-out en early check-in', x: 'Kamerstatus, toeslag, notitie voor housekeeping, bevestigen' },
        { id: 'w6d', t: 'Omboeken en kamerverhuizing', x: 'Alternatieven, prijsverschil, nieuwe kamerpas, kamer inspecteren' },
        { id: 'w6e', t: 'Externe contacten', x: 'RTC Portal (taxi), MyHotelBike, Spido en Euromast' },
        { id: 'w6f', t: 'Vraag naar de manager', x: 'Correct aannemen: naam, reden, bedrijfsgegevens noteren' }
      ],
      challenge: 'Eén klacht en één no-show zelf afgehandeld en genoteerd.',
      badge: { i: '🛡️', t: 'Klachtenkiller' }
    },
    {
      n: 7, fase: 2, titel: 'Financiële afhandeling', wp: ['B1-K2.W2'],
      doel: 'Je handelt betalingen, borg en de kasopmaak zelfstandig en foutloos af.',
      taken: [
        { id: 'w7a', t: 'Borg uitleggen, verwerken en vrijgeven', x: '€100 pre-autorisatie of cash' },
        { id: 'w7b', t: 'Openstaande kosten controleren', x: 'Overnachting, F&B, parking, city tax' },
        { id: 'w7c', t: 'Facturen en OTA-betalingen', x: 'Facturen printen of mailen; betalingen via OTA en VCC begrijpen' },
        { id: 'w7d', t: 'Kasopmaak zelf uitvoeren', x: 'Kassalade controleren en voorbereiden voor sluiting' },
        { id: 'w7e', t: 'Voorbereiding night audit', x: 'Overnachtingen, betalingen, omzet en bezetting controleren' }
      ],
      challenge: 'Drie kasopmaken zonder verschil.',
      badge: { i: '💶', t: 'Kassakoning' }
    },
    {
      n: 8, fase: 2, titel: 'Administratie bijhouden', wp: ['B1-K2.W3'],
      doel: 'Je houdt de dagelijkse administratie van de receptie zelfstandig bij.',
      taken: [
        { id: 'w8a', t: 'Aankomsten en vertrekken van morgen', x: 'Controleren, special requests noteren' },
        { id: 'w8b', t: 'No-shows controleren en melden', x: 'In de ochtenddienst' },
        { id: 'w8c', t: 'Reserveringen aanpassen', x: 'Ontbijt toevoegen, labels (honeymoon, birthday), notities' },
        { id: 'w8d', t: 'Groepsboeking invoeren', x: 'Meerdere kamers' },
        { id: 'w8e', t: 'Voorraad receptie', x: 'Aanvullen; bestellijst en stockinglijst souvenirs; leveringen noteren' },
        { id: 'w8f', t: 'Lost & found', x: 'Labelen, logboek, gast contacteren, 30 dagen bewaren' },
        { id: 'w8g', t: 'Controle- en sluitrondes', x: 'Branddeuren, lichten, toegangen, achterdeur' }
      ],
      challenge: 'Een volledige dienst afgesloten met correct ingevulde checklists en overdracht.',
      badge: { i: '📋', t: 'Admin-ninja' }
    },
    {
      n: 9, fase: 2, titel: 'Verkopen en promoten', wp: ['B1-K1.W3', 'P4-K1.W1'],
      doel: 'Je biedt bij elke check-in en elk telefoongesprek actief upselling en cross-selling aan.',
      taken: [
        { id: 'w9a', t: 'Upselling', x: 'Kamerupgrade, early check-in, late check-out, love package, ontbijt, diner' },
        { id: 'w9b', t: 'Cross-selling', x: 'Taxi (RTC), Spido, Euromast, souvenirs, fietsverhuur, parking' },
        { id: 'w9c', t: 'Restaurant promoten', x: '17:30–21:00, reserveren in Zenchef' },
        { id: 'w9d', t: 'Upsells per dienst bijhouden', x: 'Noteer hoeveel er per dienst lukken' }
      ],
      challenge: 'Een week lang upsells genoteerd en met de praktijkopleider besproken.',
      badge: { i: '🚀', t: 'Upsell-held' }
    },
    {
      n: 10, fase: 3, titel: 'Tussentijdse beoordeling (400 uur)',
      doel: 'Voortgang op de werkprocessen meten en de tweede helft van de stage bijstellen.',
      taken: [
        { id: 'w10a', t: 'Tussentijdse meting invullen (zelf)', x: 'Door de stagiair' },
        { id: 'w10b', t: 'Tussentijdse meting invullen (begeleider)', x: 'Door de praktijkopleider', bg: true },
        { id: 'w10c', t: 'Beoordeling bespreken, leerdoelen bijstellen', x: '' },
        { id: 'w10d', t: 'Urenoverzicht controleren', x: 'Circa 400 uur' },
        { id: 'w10e', t: 'Volledige diensten zelfstandig met achtervang', x: 'Ook in het weekend' }
      ],
      challenge: 'Tussentijdse beoordeling getekend en ingeleverd bij school.',
      badge: { i: '⛵', t: 'Halverwege' }
    },
    {
      n: 11, fase: 3, titel: 'Informatiemateriaal samenstellen', wp: ['B1-K2.W1'],
      doel: 'Je maakt of vernieuwt informatiemateriaal voor gasten.',
      taken: [
        { id: 'w11a', t: 'Opdracht maken', x: 'Bijv. een tipsoverzicht Rotterdam (bezienswaardigheden, restaurants, vervoer) of een FAQ voor de receptie' },
        { id: 'w11b', t: 'Welkomstkaarten en faciliteiten-info verbeteren', x: '' },
        { id: 'w11c', t: 'Laten goedkeuren door de praktijkopleider', x: '' }
      ],
      challenge: 'Materiaal opgeleverd en in gebruik.',
      badge: { i: '🗺️', t: 'Rotterdam-gids' }
    },
    {
      n: 12, fase: 3, titel: 'Passend aanbod en prijsberekening', wp: ['P4-K1.W2', 'P4-K1.W3'],
      doel: 'Je stelt een aanbod samen met bijpassende producten en berekent de prijs.',
      taken: [
        { id: 'w12a', t: 'Aanbod samenstellen', x: 'Bijv. een arrangement (kamer + ontbijt + diner + Spido) of een groepsofferte' },
        { id: 'w12b', t: 'Prijs berekenen', x: 'Inclusief city tax en extra’s' },
        { id: 'w12c', t: 'Aanbod bespreken met de supervisor', x: '' }
      ],
      challenge: 'Aanbod met prijsberekening goedgekeurd.',
      badge: { i: '🧮', t: 'Rekenwonder' }
    },
    {
      n: 13, fase: 3, titel: 'Gasten werven en aftersales', wp: ['B1-K1.W6', 'B1-K2.W4'],
      doel: 'Je denkt mee over het binnenhalen en terugbrengen van gasten.',
      taken: [
        { id: 'w13a', t: 'Reviews in GuestRevu analyseren', x: 'Volgens het SOP reviewbeleid' },
        { id: 'w13b', t: 'Verbetervoorstel schrijven', x: 'Op basis van reviews of klachten' },
        { id: 'w13c', t: 'Ideeën voor het werven van gasten', x: 'Bijv. zakelijke gasten, directe boekingen' }
      ],
      challenge: 'Verbetervoorstel besproken met de praktijkopleider.',
      badge: { i: '💡', t: 'Ideeënbus' }
    },
    {
      n: 14, fase: 4, titel: 'Groepen en zakelijke gasten', wp: ['B1-K1.W6', 'P4-K1.W2'],
      doel: 'Je bereidt groepsboekingen zelf voor en helpt zakelijke gasten.',
      taken: [
        { id: 'w14a', t: 'Groepsboeking voorbereiden', x: 'Kamers, aankomsttijden, betaling en wensen' },
        { id: 'w14b', t: 'Zakelijke gasten', x: 'Booking purpose, factuur op bedrijfsnaam' },
        { id: 'w14c', t: 'Groepsaankomst afhandelen', x: 'Samen met een collega' }
      ],
      challenge: 'Een groepsaankomst mee voorbereid en afgehandeld.',
      badge: { i: '👥', t: 'Groepsregisseur' }
    },
    {
      n: 15, fase: 4, titel: 'Avonddienst en night audit', wp: ['B1-K2.W2'],
      doel: 'Je draait avonddiensten zelf en bereidt de night audit voor.',
      taken: [
        { id: 'w15a', t: 'Avonddiensten zelf draaien met achtervang', x: 'Check-ins, sluitrondes, overdracht' },
        { id: 'w15b', t: 'Night audit voorbereiden', x: 'Zelf uitvoeren en laten controleren door de supervisor' },
        { id: 'w15c', t: 'Speciale verzoeken voor morgen klaarzetten', x: 'Late check-out, taxi, ontbijt, late parking, early check-in' }
      ],
      challenge: 'Twee avonddiensten met night audit-voorbereiding zonder correcties.',
      badge: { i: '🦉', t: 'Nachtuil' }
    },
    {
      n: 16, fase: 4, titel: 'Werken aan eigen aandachtspunten',
      doel: 'Je oefent gericht met de aandachtspunten uit de tussentijdse beoordeling.',
      taken: [
        { id: 'w16a', t: 'Aandachtspunten gericht oefenen', x: 'Uit de tussentijdse beoordeling' },
        { id: 'w16b', t: 'Testcasussen herhalen', x: 'No-show, overboeking, klacht, walk-in' },
        { id: 'w16c', t: 'Drukke weekenddienst', x: 'Met zo min mogelijk hulp' }
      ],
      challenge: 'Aandachtspunten besproken en afgevinkt.',
      badge: { i: '💪', t: 'Doorzetter' }
    },
    {
      n: 17, fase: 4, titel: 'Operationeel plan', wp: ['P4-K3.W1'],
      doel: 'Je maakt een operationeel plan.',
      taken: [
        { id: 'w17a', t: 'Operationeel plan maken', x: 'Voor een drukke dag, een groep of een evenement: bezetting, taken, communicatie met afdelingen' },
        { id: 'w17b', t: 'Plan voorleggen aan de supervisor', x: '' }
      ],
      challenge: 'Operationeel plan goedgekeurd.',
      badge: { i: '🗓️', t: 'Planner' }
    },
    {
      n: 18, fase: 4, titel: 'Begroting en financiën', wp: ['P4-K3.W2', 'P4-K3.W3'],
      doel: 'Je maakt een begrotingsvoorstel en bewaakt de financiën van de receptie.',
      taken: [
        { id: 'w18a', t: 'Begrotingsvoorstel maken', x: 'Bijv. voor de receptievoorraad of souvenirs' },
        { id: 'w18b', t: 'Financiën bewaken', x: 'Kasverschillen, openstaande rekeningen en upselling-omzet' }
      ],
      challenge: 'Begrotingsvoorstel ingeleverd.',
      badge: { i: '📊', t: 'Budgetbaas' }
    },
    {
      n: 19, fase: 5, titel: 'Volledig zelfstandig',
      doel: 'Je draait volledige diensten zelfstandig, met een collega op afstand.',
      taken: [
        { id: 'w19a', t: 'Volledige diensten zelfstandig', x: 'Ochtend en avond, collega op afstand' },
        { id: 'w19b', t: 'Bewijsmateriaal compleet maken', x: 'Voor alle werkprocessen' },
        { id: 'w19c', t: 'Zelfevaluatie op alle criteria', x: '' }
      ],
      challenge: 'Zelfstandige diensten zonder hulp, bewijsmateriaal compleet en zelfevaluatie ingeleverd.',
      badge: { i: '⭐', t: 'Zelfstandig' }
    },
    {
      n: 20, fase: 5, titel: 'Eindbeoordeling en afscheid',
      doel: 'Afronden: eindbeoordeling, 800 uur en afscheid van het team.',
      taken: [
        { id: 'w20a', t: 'Eindbeoordeling op de werkprocessen', x: 'Met de praktijkopleider' },
        { id: 'w20b', t: 'Urenoverzicht van 800 uur laten goedkeuren', x: '' },
        { id: 'w20c', t: 'Overdracht van lopende zaken en afscheid', x: '' }
      ],
      challenge: 'Eindbeoordeling getekend, stage afgerond.',
      badge: { i: '🏆', t: 'Floats Legende' }
    }
  ];

  /* De aftekenlijst (39 onderwerpen). wk = de week waarin het onderwerp hoort. */
  var LIJST = [
    ['a01', 1, 'Welkomstgesprek, functieprofiel en leerdoelen'],
    ['a02', 1, 'Rondleiding hotel'],
    ['a03', 1, 'Werktijden, pauzes, rooster, ziek- en betermelden, schooldagen'],
    ['a04', 1, 'Calamiteitenplan, ontruimingsprocedure, vluchtroutes en verzamelplaats'],
    ['a05', 1, 'Rol van de receptie bij ontruiming en noodgevallen, brandmeldpaneel'],
    ['a06', 1, 'Brandblussers, brandmelders, AED en EHBO-koffer'],
    ['a07', 1, 'Huisregels, kledingrichtlijn en AVG'],
    ['a08', 1, 'Kennismaking front office team en andere afdelingen'],
    ['a09', 1, 'Meeloopdag housekeeping en technische dienst'],
    ['a10', 1, 'Meeloopdag keuken en ontbijt'],
    ['a11', 1, 'Meeloopdag restaurant Floats'],
    ['a12', 1, 'Meeloopdag front office'],
    ['a13', 1, 'Overdracht en logboek'],
    ['a14', 1, 'Keycards uitgeven en innemen'],
    ['a15', 2, 'Informatie over het hotel en tips over Rotterdam', '1–2'],
    ['a16', 1, 'Receptie en lobby op orde, gevonden voorwerpen'],
    ['a17', 2, 'Mews: reserveringen, aankomsten en vertrekken'],
    ['a18', 2, 'Ontbijtservice in ochtenddiensten (8:00–10:00)'],
    ['a19', 2, 'Telefoon en e-mail volgens de standaard'],
    ['a20', 2, 'Check-in onder begeleiding'],
    ['a21', 2, 'Betaalterminal, betalingen en borg'],
    ['a22', 2, 'Consumpties en toeristenbelasting op de kamerrekening'],
    ['a23', 2, 'Check-out onder begeleiding'],
    ['a24', 2, 'Parkingprocedure en garages'],
    ['a25', 2, 'Klachten melden en informatie doorgeven aan afdelingen'],
    ['a26', 2, 'Kasopmaak, checklists en overdrachtsnotities'],
    ['a27', 3, 'Nieuwe reserveringen boeken in Mews'],
    ['a28', 3, 'Upselling en cross-selling'],
    ['a29', 3, 'GuestRevu en SOP reviewbeleid'],
    ['a30', 3, 'Host-functie restaurant: ontvangst, drankjes, kaart, allergenen, Alcoholwet'],
    ['a31', 3, 'Meehelpen bij housekeeping'],
    ['a32', 4, 'Check-in en check-out met een collega als achtervang'],
    ['a33', 4, 'Leerdoelen voor de rest van de stage vastgelegd'],
    ['a34', 6, 'Walk-in, no-show, late check-out, omboeken', '5–6'],
    ['a35', 7, 'Zelfstandige kasopmaak en voorbereiding night audit'],
    ['a36', 8, 'Groepsboeking, voorraad, controle- en sluitrondes'],
    ['a37', 10, 'Tussentijdse beoordeling afgerond'],
    ['a38', 18, 'Opdrachten werkprocessen P4-K1 en P4-K3', '11–18'],
    ['a39', 20, 'Eindbeoordeling en 800 uur goedgekeurd']
  ].map(function (r) { return { id: r[0], wk: r[1], t: r[2], wkLabel: r[3] || String(r[1]) }; });

  var GESPREKKEN = [
    { wk: 1, t: 'Gesprek eind week 1', min: 15, o: 'Eerste indrukken, meeloopdagen, vragen, aftekenlijst week 1' },
    { wk: 2, t: 'Tussenevaluatie', min: 20, o: 'Voortgang, Mews, check-in en check-out, aandachtspunten week 3–4, reflectievragen' },
    { wk: 4, t: 'Eindgesprek onboarding', min: 30, o: 'Criteria, zelfevaluatie, input receptionisten, leerdoelen voor de rest van de stage' },
    { wk: 8, t: 'Maandgesprek 1', min: 30, o: 'Voortgang leerdoelen en werkprocessen, uren' },
    { wk: 10, t: 'Tussentijdse beoordeling en meting', min: 45, o: 'Meting door praktijkopleider en stagiair zelf, beoordeling werkprocessen, leerdoelen bijstellen' },
    { wk: 12, t: 'Maandgesprek 2', min: 30, o: 'Commerciële opdrachten, voortgang' },
    { wk: 16, t: 'Maandgesprek 3', min: 30, o: 'Verdieping, beheeropdrachten, voorbereiding eindbeoordeling' },
    { wk: 20, t: 'Eindbeoordeling', min: 60, o: 'Alle werkprocessen, urenoverzicht, afronding' }
  ];

  var REFLECTIE = [
    'Wat vind je het leukste aan de stage tot nu toe?',
    'Wat vind je lastig?',
    'Waar ben je trots op?',
    'Wat wil je de komende weken nog oefenen?',
    'Hoe ervaar je de samenwerking met collega’s?'
  ];


  /* ---------- Klaar als: het concrete bewijs per missie (zo weten stagiair en begeleider wanneer iets af is) ---------- */
  var BEWIJS = {
    w1d1a: 'Leerdoelen van school en hotel samen opgeschreven',
    w1d1b: 'Je wijst zonder hulp de weg naar receptie, back office, kluis en stoppenkasten',
    w1d1c: 'Je kunt inloggen in Mews en weet hoe je je ziek en beter meldt',
    w1d1d: 'Je legt de ontruimingsprocedure en de rol van de receptie in eigen woorden uit',
    w1d2: 'Je noemt de 4 kamerstatussen en wat ze betekenen',
    w1d3: 'Je weet waar de allergeneninformatie ligt en hoe een bon binnenkomt',
    w1d4: '1 consumptie op een kamerrekening geboekt (met hulp)',
    w1d5: '2 check-ins geobserveerd en 1 gevonden voorwerp geregistreerd',
    w2d1: '5 telefoontjes aangenomen met de standaardbegroeting',
    w2d2: '3 check-ins onder begeleiding, met ID-controle en keycard',
    w2d3: '2 betalingen of borgen verwerkt en 1 eindafrekening gedaan',
    w2d4: '5 check-ins of check-outs bij drukte; 1 melding doorgegeven aan een afdeling',
    w2d5: 'Daily form en overdracht mee ingevuld',
    w2ook: 'Parkinggarage gezien en 1 welkomstkaart voorbereid',
    w3d1: '2 reserveringen correct in Mews geboekt',
    w3d2: '3 upsells aangeboden (staan in je dienst-check)',
    w3d3: '1 review in GuestRevu samen met de supervisor bekeken',
    w3d4: 'Een avond als host meegedraaid; je kent de allergenen en de Alcoholwet',
    w3d5: 'Een volledige dienst aan de receptie gedraaid',
    w4d1: '3 check-ins en 3 check-outs met achtervang, zonder fouten',
    w4d2: 'Telefoon, e-mail en 1 reservering zelf afgehandeld',
    w4d3: 'Zelfevaluatie op de 8 criteria ingevuld',
    w4d4: 'Kasopmaak zelf voorbereid',
    w4d5: 'Eindgesprek gevoerd, leerdoelen vastgelegd',
    w4test: 'Alle 4 testcasussen uitgespeeld met de begeleider',
    w5a: '2 avonddiensten gedraaid',
    w5b: 'Aankomstlijst 2× zelf gecontroleerd, bijzonderheden doorgegeven',
    w5c: '3 gasten naar de kamer begeleid',
    w5d: '1 walk-in (echt of als oefening) volledig afgehandeld',
    w5e: '3 gasten een persoonlijke tip gegeven',
    w6a: '1 klacht volgens de stappen afgehandeld en genoteerd',
    w6b: '1 no-show volgens de procedure verwerkt',
    w6c: '1 late check-out of early check-in geregeld en doorgegeven',
    w6d: '1 omboeking of kamerverhuizing (echt of als oefening)',
    w6e: '1 taxi, fiets of ticket voor een gast geregeld',
    w6f: '1 verzoek om de manager correct genoteerd (echt of als oefening)',
    w7a: '3 borgen verwerkt en vrijgegeven',
    w7b: '5 check-outs met controle van alle openstaande kosten',
    w7c: '2 facturen gemaild of geprint; je legt het verschil tussen OTA-betaling en VCC uit',
    w7d: 'Kasopmaak zelf gedaan',
    w7e: 'Night audit-voorbereiding 1× meegedaan',
    w8a: 'Aankomsten en vertrekken van morgen 3× gecontroleerd',
    w8b: 'No-shows in een ochtenddienst gecontroleerd en gemeld',
    w8c: '3 reserveringen aangepast (ontbijt, label of notitie)',
    w8d: '1 groepsboeking ingevoerd',
    w8e: 'Voorraad aangevuld en bestellijst bijgewerkt',
    w8f: '1 gevonden voorwerp volledig verwerkt',
    w8g: '1 sluitronde zelf gelopen',
    w9a: 'Elke dienst deze week je upsells bijgehouden in de upsell-teller',
    w9b: '3 cross-sells (taxi, Spido, Euromast, fiets, souvenir)',
    w9c: '2 restaurantreserveringen in Zenchef gemaakt',
    w9d: 'Je upsells van deze week besproken met de begeleider',
    w10a: 'Tussentijdse meting ingevuld',
    w10b: 'Meting ingevuld door de praktijkopleider',
    w10c: 'Nieuwe leerdoelen opgeschreven',
    w10d: 'Uren tot nu toe opgeteld en gecontroleerd',
    w10e: '3 volledige diensten met achtervang',
    w11a: 'Opdracht af (document, kaart of FAQ)',
    w11b: '2 verbeteringen voorgesteld',
    w11c: 'Goedgekeurd door de praktijkopleider',
    w12a: 'Aanbod op papier met alle onderdelen',
    w12b: 'Prijsberekening klopt, inclusief city tax',
    w12c: 'Feedback van de supervisor verwerkt',
    w13a: '10 reviews gelezen, 3 terugkerende punten genoteerd',
    w13b: 'Verbetervoorstel van 1 A4',
    w13c: '3 ideeën opgeschreven',
    w14a: 'Groepslijst klaar met kamers, aankomsttijden en betaling',
    w14b: '1 factuur op bedrijfsnaam gemaakt',
    w14c: 'Groep ontvangen en ingecheckt',
    w15a: '2 avonddiensten met sluitronde en overdracht',
    w15b: 'Night audit-voorbereiding zonder correcties',
    w15c: 'Verzoeken voor morgen klaargezet en gecontroleerd',
    w16a: 'Elk aandachtspunt minstens 2× geoefend',
    w16b: '4 testcasussen opnieuw uitgespeeld',
    w16c: '1 drukke weekenddienst gedraaid',
    w17a: 'Plan op papier: bezetting, taken en communicatie',
    w17b: 'Feedback van de supervisor verwerkt',
    w18a: 'Begrotingsvoorstel met bedragen',
    w18b: '1 week kasverschillen en upsell-omzet bijgehouden',
    w19a: '3 diensten zelfstandig gedraaid',
    w19b: 'Bij elk werkproces staat bewijs in de werkprocessen-map',
    w19c: 'Zelfevaluatie ingevuld',
    w20a: 'Eindbeoordeling gevoerd',
    w20b: '800 uur goedgekeurd',
    w20c: 'Overdracht gedaan en afscheid genomen'
  };

  /* ---------- Snelle weekbeoordeling: 3 focuscriteria per week; in gespreksweken alle 8 ---------- */
  var FOCUS = {
    3: ['gast', 'init', 'comm'], 5: ['gast', 'comm', 'nauw'], 6: ['gast', 'comm', 'samen'], 7: ['nauw', 'betr', 'init'],
    9: ['init', 'gast', 'comm'], 11: ['init', 'comm', 'nauw'], 13: ['init', 'gast', 'samen'], 14: ['samen', 'nauw', 'gast'],
    15: ['nauw', 'betr', 'init'], 17: ['init', 'samen', 'nauw'], 18: ['nauw', 'betr', 'init'], 19: ['gast', 'init', 'betr']
  };

  /* ---------- Weekquiz: [vraag, [antwoorden], index van het goede antwoord, uitleg]. Weken zonder eigen quiz krijgen een herhalingsquiz. ---------- */
  var QUIZ = {
    1: [
      ['Wat neemt de receptie mee bij een ontruiming?', ['De actuele gastenlijst uit Mews', 'De kassalade', 'De sleutelkast'], 0, 'Met de gastenlijst controleer je op de verzamelplaats of iedereen er is.'],
      ['Housekeeping is klaar én de kamer is gecontroleerd. Welke status?', ['Clean', 'Inspected', 'Dirty'], 1, 'Inspected = schoon en gecontroleerd, klaar voor de gast.'],
      ['Een kamer heeft een defect en kan niet verhuurd worden. Welke status?', ['Dirty', 'Out of order', 'Clean'], 1, 'Out of order: de kamer gaat buiten gebruik tot de technische dienst het heeft opgelost.'],
      ['Een hotelgast drinkt iets in het restaurant. Waar boek je dat?', ['Op de kamerrekening', 'Contant bij de bar', 'Met de hand op de factuur'], 0, 'Consumpties van hotelgasten gaan op de kamerrekening.'],
      ['Hoe lang bewaar je gevonden voorwerpen?', ['7 dagen', '30 dagen', '1 jaar'], 1, 'Labelen, in het logboek, gast contacteren en 30 dagen bewaren.']
    ],
    2: [
      ['Hoe hoog is de borg bij check-in?', ['€ 50', '€ 100', '€ 150'], 1, '€ 100 pre-autorisatie op de kaart of cash; na check-out wordt hij vrijgegeven.'],
      ['In welk systeem maak je de kamerpassen aan?', ['Mews', 'Hotek', 'Zenchef'], 1, 'Hotek maakt de keycards; Mews is het reserveringssysteem.'],
      ['Hoe neem je de telefoon op?', ['“Goedemiddag, FLOATS Hotel, met [naam], hoe kan ik u helpen?”', '“Hallo, receptie.”', '“FLOATS, zeg het maar.”'], 0, 'Altijd dagdeel, hotelnaam, je naam en een open vraag.'],
      ['Wanneer help je mee bij het ontbijt?', ['8:00–10:00 in elke ochtenddienst', '7:00–9:00 in het weekend', 'Alleen als het druk is'], 0, 'In elke ochtenddienst werk je van 8:00 tot 10:00 mee bij het ontbijt.'],
      ['Wat boek je naast de overnachting altijd op de rekening?', ['Toeristenbelasting (city tax)', 'Parking', 'Ontbijt'], 0, 'City tax hoort altijd bij een verblijf.']
    ],
    3: [
      ['In welk systeem maak je restaurantreserveringen?', ['Mews', 'Zenchef', 'GuestRevu'], 1, 'Zenchef is voor het restaurant.'],
      ['Waar volg je reviews op?', ['GuestRevu', 'Eitje', 'Hotek'], 0, 'GuestRevu, volgens het SOP reviewbeleid.'],
      ['Een gast vraagt om een afwijkende prijs. Wat doe je?', ['Zelf korting geven', 'Overleggen met de receptionist of supervisor', 'Meteen weigeren'], 1, 'Wijzigingen, annuleringen en afwijkende prijzen gaan via receptionist of supervisor.'],
      ['Welke van deze is cross-selling?', ['Een kamerupgrade', 'Spido-tickets', 'Late check-out'], 1, 'Cross-selling = een ander product erbij (Spido, Euromast, taxi). Upselling = iets beters van hetzelfde.'],
      ['Mag je alcohol schenken aan een gast van 17?', ['Ja, als de ouders erbij zijn', 'Nee', 'Alleen bier'], 1, 'Alcoholwet: geen alcohol onder de 18. Bij twijfel vraag je om ID.']
    ],
    4: [
      ['Wat is stap 1 van de check-in?', ['Verwelkomen', 'Voorbereiding: de aankomstlijst in Mews', 'ID-controle'], 1, 'Je bereidt je voor vóór de gast er is: naam, nachten, kamertype, betaalstatus, opmerkingen.'],
      ['Welke stap komt direct na de ID-controle?', ['Borg', 'Reservering bevestigen', 'Afscheid'], 1, '1 voorbereiding · 2 verwelkomen · 3 ID · 4 reservering bevestigen · 5 borg · 6 begeleiden · 7 persoonlijk contact · 8 afsluiten.'],
      ['Hoe leg je de borg uit in het Engels?', ['“We require a €100 deposit. This is temporarily held on your card and will be automatically released after check-out.”', '“You have to pay 100 euro extra.”', '“The deposit is not refundable.”'], 0, 'Kort, vriendelijk, en zeg erbij dat hij automatisch wordt vrijgegeven.'],
      ['Hoeveel stappen heeft de check-out?', ['4', '6', '8'], 1, 'Begroeten · controleren · betaling · factuur · bagage of taxi · afscheid.'],
      ['Tijdens een check-in klopt de betaling niet. Wat doe je?', ['Direct overleggen met je collega', 'Laten zitten', 'De gast morgen laten terugkomen'], 0, 'Bij afwijkingen in betaling of reservering overleg je direct.']
    ],
    5: [
      ['Wat controleer je per reservering op de aankomstlijst?', ['Naam, nachten, kamertype, betaalstatus en opmerkingen', 'Alleen de naam', 'Alleen de betaalstatus'], 0, 'Zo zie je bijzonderheden (allergie, wensen) vóór de gast er is.'],
      ['Wanneer is het restaurant open?', ['17:30–21:00', '18:00–22:00', '12:00–21:00'], 0, 'Restaurant op de begane grond, 17:30–21:00.'],
      ['Tot hoe laat is de bar open?', ['22:00', 'Middernacht', '02:00'], 1, 'De bar is open tot middernacht.'],
      ['Er komt een walk-in. Wat doe je eerst?', ['Borg vragen', 'Beschikbaarheid checken', 'Een keycard maken'], 1, 'Beschikbaarheid · dagprijs noemen · gegevens · borg · normale check-in.'],
      ['Welke vraag past bij “persoonlijk contact”?', ['“Is this your first time staying with us?”', '“How long are you staying?”', '“Do you want to pay now?”'], 0, 'Daarmee open je het gesprek en kun je tips geven.']
    ],
    6: [
      ['Een no-show is al betaald via het boekingskanaal. Wat doe je met de fee?', ['Kwijtschelden', 'Niet kwijtschelden; no-show markeren in het extranet', 'Terugstorten'], 1, 'Betaald → no-show markeren, fee niet kwijtschelden.'],
      ['Met welke reden annuleer je een no-show in Mews?', ['“no show”', '“cancelled by guest”', 'Geen reden nodig'], 0, 'Reden “no show” plus een notitie met de actie en je naam.'],
      ['Iemand belt en vraagt naar de manager. Wat doe je?', ['Direct doorverbinden', 'Naam, reden en bedrijf noteren; niet direct doorverbinden', 'Zeggen dat de manager er niet is'], 1, 'Eerst noteren, dan overleggen.'],
      ['Wat is de eerste stap bij een klacht?', ['Compensatie aanbieden', 'Rustig luisteren en begrip tonen', 'Doorverwijzen'], 1, 'Luisteren · begrip · excuses · compensatie in overleg · noteren in logboek en Excel.'],
      ['Via welk portal bestel je een taxi?', ['RTC Portal', 'MyHotelBike', 'Mews'], 0, 'RTC voor taxi’s, MyHotelBike voor fietsen.']
    ],
    7: [
      ['Wanneer wordt de borg vrijgegeven?', ['Binnen enkele werkdagen na check-out', 'Direct bij check-in', 'Na een maand'], 0, 'De pre-autorisatie vervalt na check-out binnen enkele werkdagen.'],
      ['Welke kosten controleer je bij check-out?', ['Overnachting, F&B, parking en city tax', 'Alleen de overnachting', 'Alleen de minibar'], 0, 'Alles wat open staat, zodat de gast niet achteraf een rekening krijgt.'],
      ['Wat is een VCC?', ['Een virtuele creditcard van een boekingskanaal', 'Een cadeaubon', 'Een kamerpas'], 0, 'Booking.com en Expedia betalen soms met een virtuele kaart.'],
      ['Wat controleer je bij de voorbereiding van de night audit?', ['Overnachtingen, betalingen, omzet en bezetting', 'Alleen de kassa', 'De schoonmaaklijst'], 0, 'De administratieve afsluiting van de hotelwerkdag.'],
      ['Wanneer is een kasopmaak goed?', ['Als er geen verschil is', 'Als de omzet hoog is', 'Als hij snel klaar is'], 0, 'Doel van week 7: drie kasopmaken zonder verschil.']
    ],
    8: [
      ['Wanneer controleer je de no-shows?', ['In de ochtenddienst', 'In de avonddienst', 'Aan het eind van de week'], 0, 'De ochtenddienst controleert en meldt de no-shows.'],
      ['Wat zet je op het label van een gevonden voorwerp?', ['Datum, locatie en kamernummer', 'De naam van de vinder', 'Niets'], 0, 'Daarna in het logboek, en de gast contacteren.'],
      ['Wat check je tijdens de sluitronde?', ['Branddeuren, lichten, toegangen en de achterdeur', 'Alleen de lobby', 'Alle kamers'], 0, 'Zo is het hotel veilig voor de nacht.'],
      ['Een gast is op huwelijksreis. Wat doe je in Mews?', ['Het label “honeymoon” toevoegen', 'Niets', 'Zonder te vragen upgraden'], 0, 'Labels zorgen dat het hele team het ziet.'],
      ['Wat doe je met een levering?', ['Noteren en wegzetten', 'Bij de receptie laten staan', 'Terugsturen'], 0, 'Leveringen noteer je en zet je direct weg.']
    ],
    9: [
      ['Welke van deze is upselling?', ['Kamerupgrade', 'Taxi', 'Euromast-ticket'], 0, 'Upselling = iets beters of meer van het verblijf zelf.'],
      ['Wanneer bied je upselling aan?', ['Bij elke check-in en elk telefoongesprek', 'Alleen als de gast erom vraagt', 'Nooit als het druk is'], 0, 'Dat is het weekdoel van week 9.'],
      ['Welke van deze is cross-selling?', ['Late check-out', 'Ontbijt', 'Fietsverhuur'], 2, 'Een fiets is een ander product dan de kamer: cross-selling.'],
      ['Een gast komt om 19:00 aan en heeft honger. Wat bied je aan?', ['Het restaurant op de begane grond, open tot 21:00', 'Een pizza laten bezorgen', 'Niets'], 0, 'Restaurant promoten en meteen reserveren in Zenchef.'],
      ['Waarom houd je je upsells per dienst bij?', ['Om te zien dat je beter wordt', 'Om collega’s te controleren', 'Omdat het moet van school'], 0, 'Wat je meet, kun je verbeteren.']
    ],
    15: [
      ['Wat zet je klaar voor de volgende dag?', ['Late check-out, taxi, ontbijt, late parking en early check-in', 'Alleen de ontbijtlijst', 'Niets, dat doet de ochtend'], 0, 'Speciale verzoeken voor morgen staan klaar vóór je naar huis gaat.'],
      ['Wie controleert jouw night audit-voorbereiding?', ['De supervisor', 'Housekeeping', 'Niemand'], 0, 'Doel: twee avonddiensten zonder correcties.'],
      ['Wat hoort bij een goede overdracht?', ['Bijzonderheden in het logboek en mondeling aan de volgende dienst', 'Alleen de kassa tellen', 'Een berichtje in de groepsapp'], 0, 'Zo weet de volgende dienst precies wat er speelt.'],
      ['Waar let je op bij annuleringsvoorwaarden?', ['Voor of na 48 uur, non-refundable of flex', 'Alleen de prijs', 'De nationaliteit van de gast'], 0, 'Dat bepaalt of de gast kosteloos kan annuleren.'],
      ['Wat doe je met de keycards bij check-out?', ['Innemen', 'De gast laten houden', 'Weggooien'], 0, 'Keycards uitgeven en innemen hoort bij je vaste taken.']
    ]
  };

  /* ---------- Spiekbriefje en flashcards ---------- */
  var FLASH = [
    { id: 'f1', g: 'Check-in en check-out', v: 'De 8 stappen van de check-in', a: '1 Voorbereiding (aankomstlijst) · 2 Verwelkomen (opstaan, oogcontact) · 3 ID-controle · 4 Reservering bevestigen · 5 Borg (€ 100) · 6 Begeleiden en informeren · 7 Persoonlijk contact · 8 Afsluiten' },
    { id: 'f2', g: 'Check-in en check-out', v: 'De 6 stappen van de check-out', a: '1 Begroeten · 2 Controleren (openstaande kosten) · 3 Betaling · 4 Factuur · 5 Bagage of taxi · 6 Afscheid' },
    { id: 'f3', g: 'Standaardzinnen', v: 'Verwelkomen (Engels)', a: '“Good afternoon, welcome to FLOATS Hotel, how may I help you?” – “May I have your name, please?”' },
    { id: 'f4', g: 'Standaardzinnen', v: 'Borg uitleggen (Engels)', a: '“We require a €100 deposit. This is temporarily held on your card and will be automatically released after check-out.”' },
    { id: 'f5', g: 'Standaardzinnen', v: 'Reservering bevestigen (Engels)', a: '“I see a reservation for 2 nights in a Terrace Double Room, including breakfast. Is that correct?”' },
    { id: 'f6', g: 'Standaardzinnen', v: 'Afscheid bij check-out (Engels)', a: '“Thank you very much for staying with us at FLOATS Hotel. Have a pleasant journey and we hope to welcome you again!”' },
    { id: 'f7', g: 'Standaardzinnen', v: 'Telefoon opnemen', a: '“Goedemiddag, FLOATS Hotel, met [naam], hoe kan ik u helpen?” Afsluiten: “Dank u wel voor uw telefoontje en nog een fijne dag.”' },
    { id: 'f8', g: 'Procedures', v: 'No-show', a: 'Overdracht nachtdienst (kamer + naam) · boekingskanaal controleren · betaald → no-show markeren in het extranet, fee niet kwijtschelden · niet betaald → creditcard/pre-autorisatie controleren · in Mews annuleren met reden “no show” · notitie met actie en je naam' },
    { id: 'f9', g: 'Procedures', v: 'Walk-in', a: 'Beschikbaarheid checken · dagprijs noemen (incl./excl. ontbijt) · gegevens laten invullen · borg · normale check-in' },
    { id: 'f10', g: 'Procedures', v: 'Late check-out / early check-in', a: 'Kamerstatus in Mews · toeslag uitleggen en invoeren · notitie voor housekeeping en FO · bevestigen aan de gast' },
    { id: 'f11', g: 'Procedures', v: 'Omboeken / kamerverhuizing', a: 'Alternatieven bekijken · prijsverschil uitleggen · bagagehulp · nieuwe pas · oude kamer uitchecken · nieuwe kamer inspecteren' },
    { id: 'f12', g: 'Procedures', v: 'Klacht', a: 'Rustig luisteren · begrip tonen · excuses · kleine compensatie in overleg (drankje, upgrade, korting) · noteren in logboek en Excel · zo nodig doorverwijzen' },
    { id: 'f13', g: 'Procedures', v: 'Vraag naar de manager', a: 'Niet direct doorverbinden · naam, reden en bedrijf noteren · bij twijfel in de wacht of een terugbelafspraak' },
    { id: 'f14', g: 'Procedures', v: 'Lost & found', a: 'Labelen met datum, locatie en kamernummer · logboek · gast contacteren · vaste plek · na 30 dagen weg' },
    { id: 'f15', g: 'Procedures', v: 'Rol van de receptie bij ontruiming', a: 'Brandalarm · 112 bellen · BHV’ers waarschuwen · actuele gastenlijst uit Mews meenemen · gasten naar de verzamelplaats · aanwezigheid controleren' },
    { id: 'f16', g: 'Hotel', v: 'De 4 kamerstatussen', a: 'Clean · Dirty · Inspected · Out of order' },
    { id: 'f17', g: 'Hotel', v: 'Tijden restaurant, bar en ontbijtservice', a: 'Restaurant 17:30–21:00 (begane grond) · bar tot middernacht · jij helpt bij het ontbijt 8:00–10:00 in elke ochtenddienst' },
    { id: 'f20', g: 'Hotel', v: 'Einde dienst', a: 'Kassa afgesloten · werkplek netjes · uitgelogd uit Mews · overdracht gedaan · uitgeklokt' },
    { id: 'f18', g: 'Systemen', v: 'Welk systeem waarvoor?', a: 'Mews: reserveringen en gasten · Hotek: keycards · Zenchef: restaurant · GuestRevu: reviews · RTC Portal: taxi · MyHotelBike: fietsen · Eitje: rooster · Examenwerk/Eduarte: uren' },
    { id: 'f19', g: 'Verkoop', v: 'Upselling vs. cross-selling', a: 'Upselling: upgrade, kamercomfort, early check-in, late check-out, love package, ontbijt, diner · Cross-selling: taxi (RTC), Spido, Euromast, souvenirs, fietsverhuur, parking' }
  ];

  /* ---------- Upsell-teller ---------- */
  var UPSELL = [
    { k: 'upgrade', t: 'Upgrade', i: '⬆️' },
    { k: 'ontbijt', t: 'Ontbijt', i: '🥐' },
    { k: 'tijd', t: 'Early/late', i: '🕐' },
    { k: 'diner', t: 'Diner', i: '🍽️' },
    { k: 'parking', t: 'Parking', i: '🅿️' },
    { k: 'cross', t: 'Cross-sell', i: '🎟️' }
  ];
  var MOOD = ['😣', '😕', '🙂', '😄', '🤩'];

  return { WP: WP, FASES: FASES, CRITERIA: CRITERIA, STERREN: STERREN, LEVELS: LEVELS, XP: XP, WEKEN: WEKEN, LIJST: LIJST, GESPREKKEN: GESPREKKEN, REFLECTIE: REFLECTIE, BEWIJS: BEWIJS, FOCUS: FOCUS, QUIZ: QUIZ, FLASH: FLASH, UPSELL: UPSELL, MOOD: MOOD, UREN_TOTAAL: 800, UREN_WEEK: 40 };
})();
