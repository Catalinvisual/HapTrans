// Engine labels for the Pricing Engine and the Cost Engine, in the seven
// languages used across HapCargo: [ro, en, nl, de, fr, es, pl].
// One row per key. Keys are the stable identifiers the server returns in
// `breakdown[].key`, `warnings[]`, `lines[].key` and `floorApplied`.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;
type Lang = (typeof LANGS)[number];
type CompactRow = [string, string, string, string, string, string, string];

export const PRICING_I18N: Record<string, CompactRow> = {
  // Transport modes
  mode_ftl: ['Camion complet', 'Full truck load', 'Volledige vrachtwagen', 'Komplettladung', 'Camion complet', 'Camión completo', 'Pełna ciężarówka'],
  mode_groupage: ['Grupaj', 'Groupage', 'Groepage', 'Sammelgut', 'Groupage', 'Grupaje', 'Grupowanie'],
  mode_express: ['Express', 'Express', 'Express', 'Express', 'Express', 'Exprés', 'Ekspres'],

  // Price components (additive lines)
  line_transport: ['Transport', 'Transport', 'Transport', 'Transport', 'Transport', 'Transporte', 'Transport'],
  line_weight_surcharge: ['Supliment greutate', 'Weight surcharge', 'Gewichtstoeslag', 'Gewichtszuschlag', 'Supplément poids', 'Suplemento por peso', 'Dopłata za wagę'],
  line_fuel_surcharge: ['Supliment combustibil', 'Fuel surcharge', 'Brandstoftoeslag', 'Kraftstoffzuschlag', 'Supplément carburant', 'Suplemento de combustible', 'Dopłata paliwowa'],
  line_handling: ['Manipulare', 'Handling', 'Afhandeling', 'Abwicklung', 'Manutention', 'Manipulación', 'Obsługa'],
  line_adr: ['ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR'],
  line_frigo: ['Transport frigorific', 'Refrigerated transport', 'Koeltransport', 'Kühltransport', 'Transport frigorifique', 'Transporte frigorífico', 'Transport chłodniczy'],
  line_urgent: ['Transport urgent', 'Urgent transport', 'Spoedtransport', 'Express-Transport', 'Transport urgent', 'Transporte urgente', 'Transport pilny'],
  line_tail_lift: ['Platformă hidraulică', 'Tail lift', 'Laadklep', 'Ladebordwand', 'Hayon', 'Trampilla', 'Winda załadunkowa'],
  line_night: ['Transport nocturn', 'Night transport', 'Nachtvervoer', 'Nachtfahrt', 'Transport de nuit', 'Transporte nocturno', 'Transport nocny'],
  line_weekend: ['Transport weekend', 'Weekend transport', 'Weekendvervoer', 'Wochenendtransport', 'Transport le week-end', 'Transporte de fin de semana', 'Transport weekendowy'],
  line_holiday: ['Transport în sărbători', 'Holiday transport', 'Feestdagvervoer', 'Feiertagstransport', 'Transport les jours fériés', 'Transporte en festivos', 'Transport świąteczny'],
  line_margin: ['Marjă', 'Margin', 'Marge', 'Marge', 'Marge', 'Margen', 'Marża'],
  line_floor_min_trip_price: ['Prag preț minim cursă', 'Minimum trip price floor', 'Minimum ritprijs', 'Mindestpreis pro Fahrt', 'Prix minimum par course', 'Precio mínimo por viaje', 'Minimalna cena kursu'],
  line_floor_min_price_per_km: ['Prag preț minim €/km', 'Minimum €/km floor', 'Minimum €/km', 'Mindestpreis €/km', 'Minimum €/km', 'Mínimo €/km', 'Minimum €/km'],
  line_floor_cost_floor: ['Prag cost flotă', 'Fleet cost floor', 'Kostenvloer vloot', 'Kostenuntergrenze Flotte', 'Plancher de coût flotte', 'Suelo de coste de flota', 'Minimalny koszt floty'],

  // Cost Engine lines
  line_vehicle: ['Vehicul', 'Vehicle', 'Voertuig', 'Fahrzeug', 'Véhicule', 'Vehículo', 'Pojazd'],
  line_fuel: ['Combustibil', 'Fuel', 'Brandstof', 'Kraftstoff', 'Carburant', 'Combustible', 'Paliwo'],
  line_maintenance: ['Mentenanță', 'Maintenance', 'Onderhoud', 'Wartung', 'Entretien', 'Mantenimiento', 'Serwis'],
  line_fixed: ['Costuri fixe', 'Fixed costs', 'Vaste kosten', 'Fixkosten', 'Coûts fixes', 'Costes fijos', 'Koszty stałe'],
  line_tolls: ['Taxe de drum', 'Tolls', 'Tolheffingen', 'Maut', 'Péages', 'Peajes', 'Opłaty drogowe'],
  line_driver: ['Șofer', 'Driver', 'Chauffeur', 'Fahrer', 'Chauffeur', 'Conductor', 'Kierowca'],
  line_trailer_variable: ['Remorcă — cost variabil', 'Trailer — variable cost', 'Oplegger — variabele kosten', 'Auflieger — variable Kosten', 'Remorque — coût variable', 'Remolque — coste variable', 'Naczepa — koszt zmienny'],
  line_trailer_fixed: ['Remorcă — cost fix', 'Trailer — fixed cost', 'Oplegger — vaste kosten', 'Auflieger — Fixkosten', 'Remorque — coût fixe', 'Remolque — coste fijo', 'Naczepa — koszt stały'],
  line_trailer_fridge: ['Remorcă — agregat frigorific', 'Trailer — refrigeration unit', 'Oplegger — koelunit', 'Auflieger — Kühlaggregat', 'Remorque — groupe frigorifique', 'Remolque — equipo frigorífico', 'Naczepa — agregat chłodniczy'],
  line_overhead: ['Overhead alocat', 'Allocated overhead', 'Toegerekende overhead', 'Umlagekosten', 'Frais généraux alloués', 'Gastos generales asignados', 'Koszty ogólne alokowane'],

  // Cost quality
  cost_quality_complete: ['Cost complet', 'Complete cost', 'Volledige kosten', 'Vollständige Kosten', 'Coût complet', 'Coste completo', 'Koszt kompletny'],
  cost_quality_partial: ['Cost parțial — lipsesc date', 'Partial cost — missing data', 'Gedeeltelijke kosten — gegevens ontbreken', 'Teilkosten — Daten fehlen', 'Coût partiel — données manquantes', 'Coste parcial: faltan datos', 'Koszt częściowy — brak danych'],
  cost_quality_unavailable: ['Cost indisponibil', 'Cost unavailable', 'Kosten niet beschikbaar', 'Kosten nicht verfügbar', 'Coût indisponible', 'Coste no disponible', 'Koszt niedostępny'],

  // Warnings returned by the engine
  warn_transport_mode_inferred: ['Tipul de transport a fost dedus din numărul de paleți. Selectați FTL, grupaj sau express.', 'The transport type was inferred from the pallet count. Select FTL, groupage or express.', 'Het transporttype is afgeleid van het aantal pallets. Kies FTL, groepage of express.', 'Der Transporttyp wurde aus der Palettenzahl abgeleitet. Wählen Sie FTL, Sammelgut oder Express.', 'Le type de transport a été déduit du nombre de palettes. Choisissez FTL, groupage ou express.', 'El tipo de transporte se dedujo del número de palés. Seleccione FTL, grupaje o exprés.', 'Typ transportu wywnioskowano z liczby palet. Wybierz FTL, grupowanie lub ekspres.'],
  warn_margin_capped: ['Marja solicitată {requested}% depășește maximul de {max}%. S-a aplicat {applied}%.', 'The requested margin {requested}% exceeds the {max}% maximum. {applied}% was applied.', 'De gevraagde marge {requested}% overschrijdt het maximum van {max}%. {applied}% is toegepast.', 'Die angeforderte Marge von {requested}% überschreitet das Maximum von {max}%. Angewendet wurden {applied}%.', 'La marge demandée de {requested}% dépasse le maximum de {max}%. {applied}% a été appliqué.', 'El margen solicitado del {requested}% supera el máximo del {max}%. Se aplicó el {applied}%.', 'Żądana marża {requested}% przekracza maksimum {max}%. Zastosowano {applied}%.'],
  warn_no_fleet_cost_rate: ['Niciun camion nu are un cost €/km configurat; prețul se bazează doar pe tarif.', 'No truck has a configured €/km cost; the price relies on the tariff only.', 'Geen vrachtwagen heeft een ingestelde €/km-kost; de prijs is alleen op het tarief gebaseerd.', 'Kein Lkw hat Kosten pro km konfiguriert; der Preis basiert nur auf dem Tarif.', 'Aucun camion n’a de coût au km configuré ; le prix repose uniquement sur le tarif.', 'Ningún camión tiene un coste €/km configurado; el precio se basa solo en la tarifa.', 'Żadna ciężarówka nie ma skonfigurowanego kosztu €/km; cena opiera się tylko na taryfie.'],

  // Settings screen — structure
  rules_title: ['Reguli de preț cu dată de aplicare', 'Dated pricing rules', 'Prijsregels met ingangsdatum', 'Preisregeln mit Gültigkeitsdatum', 'Règles tarifaires datées', 'Reglas de precio con fecha', 'Zasady cenowe z datą obowiązywania'],
  rules_description: ['Fiecare regulă are valoare, unitate, stare și perioadă de valabilitate. Ofertele emise păstrează versiunea cu care au fost calculate.', 'Every rule has a value, unit, state and validity period. Issued offers keep the version they were calculated with.', 'Elke regel heeft een waarde, eenheid, status en geldigheidsperiode. Verzonden offertes behouden de versie waarmee ze zijn berekend.', 'Jede Regel hat Wert, Einheit, Status und Gültigkeitszeitraum. Versendete Angebote behalten die Version, mit der sie berechnet wurden.', 'Chaque règle a une valeur, une unité, un état et une période de validité. Les offres émises gardent la version utilisée pour leur calcul.', 'Cada regla tiene valor, unidad, estado y periodo de validez. Las ofertas emitidas conservan la versión con la que se calcularon.', 'Każda zasada ma wartość, jednostkę, stan i okres obowiązywania. Wysłane oferty zachowują wersję użyta do wyliczenia.'],
  rules_loading: ['Se încarcă regulile…', 'Loading rules…', 'Regels laden…', 'Regeln werden geladen…', 'Chargement des règles…', 'Cargando reglas…', 'Ładowanie zasad…'],
  rules_load_failed: ['Regulile nu au putut fi încărcate.', 'The rules could not be loaded.', 'De regels konden niet worden geladen.', 'Die Regeln konnten nicht geladen werden.', 'Les règles n’ont pas pu être chargées.', 'No se pudieron cargar las reglas.', 'Nie udało się wczytać zasad.'],
  retry: ['Reîncearcă', 'Retry', 'Opnieuw', 'Erneut versuchen', 'Réessayer', 'Reintentar', 'Ponów'],
  rules_valid_on: ['Valabile la', 'Valid on', 'Geldig op', 'Gültig am', 'Valables le', 'Válidas el', 'Obowiązują od'],
  rules_source_legacy: ['Sursă: setările vechi (tabela nu este încă migrată)', 'Source: legacy settings (table not migrated yet)', 'Bron: oude instellingen (tabel nog niet gemigreerd)', 'Quelle: alte Einstellungen (Tabelle noch nicht migriert)', 'Source : anciens réglages (table pas encore migrée)', 'Origen: ajustes antiguos (tabla aún sin migrar)', 'Źródło: stare ustawienia (tabela jeszcze niezmigrowana)'],
  rules_missing_required: ['Reguli obligatorii lipsă — prețul nu poate fi calculat', 'Required rules missing — price cannot be calculated', 'Verplichte regels ontbreken — prijs kan niet worden berekend', 'Pflichtregeln fehlen — Preis kann nicht berechnet werden', 'Règles obligatoires manquantes — prix incalculable', 'Faltan reglas obligatorias: no se puede calcular el precio', 'Brak wymaganych zasad — nie można obliczyć ceny'],
  rules_unconfigured_not_zero: ['Reguli neconfigurate (nu se aplică 0)', 'Unconfigured rules (not treated as 0)', 'Niet-geconfigureerde regels (niet als 0)', 'Nicht konfigurierte Regeln (nicht als 0)', 'Règles non configurées (pas traitées comme 0)', 'Reglas sin configurar (no se tratan como 0)', 'Zasady nieskonfigurowane (nie traktowane jako 0)'],
  rules_saved: ['Regulile au fost salvate cu dată de aplicare.', 'Rules saved with their effective date.', 'Regels opgeslagen met ingangsdatum.', 'Regeln mit Gültigkeitsdatum gespeichert.', 'Règles enregistrées avec leur date d’effet.', 'Reglas guardadas con su fecha de efecto.', 'Zasady zapisane z datą obowiązywania.'],
  rules_save_failed: ['Salvarea a eșuat. Verifică valorile și intervalele.', 'Saving failed. Check the values and periods.', 'Opslaan mislukt. Controleer waarden en periodes.', 'Speichern fehlgeschlagen. Werte und Zeiträume prüfen.', 'Échec de l’enregistrement. Vérifiez les valeurs et périodes.', 'Error al guardar. Revise valores y periodos.', 'Zapis nieudany. Sprawdź wartości i okresy.'],
  rules_save: ['Salvează regulile modificate', 'Save changed rules', 'Gewijzigde regels opslaan', 'Geänderte Regeln speichern', 'Enregistrer les règles modifiées', 'Guardar reglas modificadas', 'Zapisz zmienione zasady'],
  rules_reload: ['Reîncarcă', 'Reload', 'Herladen', 'Neu laden', 'Recharger', 'Recargar', 'Odśwież'],
  rules_history_note: ['Modificările creează o versiune nouă; ofertele vechi rămân neschimbate.', 'Changes create a new version; existing offers stay unchanged.', 'Wijzigingen maken een nieuwe versie; bestaande offertes blijven ongewijzigd.', 'Änderungen erzeugen eine neue Version; bestehende Angebote bleiben unverändert.', 'Les modifications créent une nouvelle version ; les offres existantes restent inchangées.', 'Los cambios crean una versión nueva; las ofertas existentes no cambian.', 'Zmiany tworzą nową wersję; istniejące oferty pozostają bez zmian.'],
  pricing_section_commercial: ['Reguli comerciale', 'Commercial pricing rules', 'Commerciële prijsregels', 'Kommerzielle Preisregeln', 'Règles tarifaires commerciales', 'Reglas comerciales de precio', 'Komercyjne zasady cenowe'],
  pricing_section_minimum: ['Praguri minime de preț', 'Minimum price rules', 'Minimumprijsregels', 'Mindestpreisregeln', 'Règles de prix minimum', 'Reglas de precio mínimo', 'Minimalne zasady cenowe'],
  pricing_section_surcharges: ['Suplimente transport special', 'Special transport surcharges', 'Toeslagen speciaal transport', 'Zuschläge Sondertransport', 'Suppléments transport spécial', 'Recargos de transporte especial', 'Dopłaty transportu specjalnego'],
  pricing_section_volume: ['Preț pe paleți și volum', 'Pallet and volume pricing', 'Prijs per pallet en volume', 'Paletten- und Volumenpreise', 'Tarification palettes et volume', 'Precio por palés y volumen', 'Wycena palet i objętości'],
  pricing_section_quote: ['Oferte: valabilitate și plată', 'Offers: validity and payment', 'Offertes: geldigheid en betaling', 'Angebote: Gültigkeit und Zahlung', 'Offres : validité et paiement', 'Ofertas: validez y pago', 'Oferty: ważność i płatność'],
  pricing_section_cost_model_hint: ['Costurile interne (camion, remorcă, șofer, taxe) se configurează în Flotă. Aici se setează doar regulile comerciale — cu o singură valoare implicită, în catalogul serverului.', 'Internal costs (truck, trailer, driver, tolls) are configured in Fleet. Only commercial rules are set here — with a single default, in the server catalogue.', 'Interne kosten (vrachtwagen, oplegger, chauffeur, tol) stel je in bij Vloot. Hier staan alleen commerciële regels — met één standaardwaarde in de servercatalogus.', 'Interne Kosten (Lkw, Auflieger, Fahrer, Maut) werden in der Flotte gepflegt. Hier stehen nur kommerzielle Regeln — mit einem einzigen Standardwert im Serverkatalog.', 'Les coûts internes (camion, remorque, chauffeur, péages) se règlent dans la Flotte. Ici, uniquement les règles commerciales — avec une seule valeur par défaut, dans le catalogue serveur.', 'Los costes internos (camión, remolque, conductor, peajes) se configuran en Flota. Aquí solo las reglas comerciales, con un único valor por defecto en el catálogo del servidor.', 'Koszty wewnętrzne (ciężarówka, naczepa, kierowca, opłaty) ustawia się w Flocie. Tutaj tylko zasady komercyjne — z jedną wartością domyślną w katalogu serwera.'],
  rule_state_active: ['activă', 'active', 'actief', 'aktiv', 'active', 'activa', 'aktywna'],
  rule_state_disabled: ['dezactivată', 'disabled', 'uitgeschakeld', 'deaktiviert', 'désactivée', 'desactivada', 'wyłączona'],
  rule_state_unconfigured: ['neconfigurată', 'unconfigured', 'niet geconfigureerd', 'nicht konfiguriert', 'non configurée', 'sin configurar', 'nieskonfigurowana'],
  rule_enabled: ['Activă', 'Enabled', 'Actief', 'Aktiv', 'Active', 'Activa', 'Aktywna'],
  rule_valid_from: ['Valabilă de la', 'Valid from', 'Geldig vanaf', 'Gültig ab', 'Valable à partir du', 'Válida desde', 'Obowiązuje od'],
  rule_valid_to: ['Valabilă până la', 'Valid to', 'Geldig tot', 'Gültig bis', 'Valable jusqu’au', 'Válida hasta', 'Obowiązuje do'],
  rule_bounds: ['Interval permis: {min} – {max}', 'Allowed range: {min} – {max}', 'Toegestaan bereik: {min} – {max}', 'Zulässiger Bereich: {min} – {max}', 'Plage autorisée : {min} – {max}', 'Rango permitido: {min} – {max}', 'Dozwolony zakres: {min} – {max}'],
  rule_modes_all: ['Toate tipurile', 'All transport types', 'Alle transporttypen', 'Alle Transportarten', 'Tous les types', 'Todos los tipos', 'Wszystkie typy'],
  validation_required: ['Valoarea este obligatorie.', 'A value is required.', 'Een waarde is verplicht.', 'Ein Wert ist erforderlich.', 'Une valeur est requise.', 'El valor es obligatorio.', 'Wartość jest wymagana.'],
  validation_number: ['Introdu o valoare numerică.', 'Enter a numeric value.', 'Voer een numerieke waarde in.', 'Geben Sie einen numerischen Wert ein.', 'Saisissez une valeur numérique.', 'Introduce un valor numérico.', 'Podaj wartość liczbową.'],
  validation_min: ['Valoarea minimă este {min}.', 'The minimum is {min}.', 'Het minimum is {min}.', 'Der Mindestwert ist {min}.', 'Le minimum est {min}.', 'El mínimo es {min}.', 'Minimum to {min}.'],
  validation_max: ['Valoarea maximă este {max}.', 'The maximum is {max}.', 'Het maximum is {max}.', 'Der Höchstwert ist {max}.', 'Le maximum est {max}.', 'El máximo es {max}.', 'Maksimum to {max}.'],
  validation_date: ['Data trebuie să fie în format AAAA-LL-ZZ.', 'The date must be YYYY-MM-DD.', 'De datum moet JJJJ-MM-DD zijn.', 'Das Datum muss JJJJ-MM-TT sein.', 'La date doit être AAAA-MM-JJ.', 'La fecha debe ser AAAA-MM-DD.', 'Data musi być w formacie RRRR-MM-DD.'],
  validation_period: ['Sfârșitul perioadei nu poate fi înainte de început.', 'The period cannot end before it starts.', 'De periode kan niet eindigen voor de start.', 'Der Zeitraum darf nicht vor dem Start enden.', 'La période ne peut pas se terminer avant son début.', 'El periodo no puede terminar antes de empezar.', 'Okres nie może kończyć się przed rozpoczęciem.'],

  // Rule labels and explanations
  rule_base_rate_per_km: ['Tarif comercial €/km', 'Commercial rate €/km', 'Commercieel tarief €/km', 'Kommerzieller Satz €/km', 'Tarif commercial €/km', 'Tarifa comercial €/km', 'Stawka handlowa €/km'],
  rule_base_rate_per_km_hint: ['Prețul de bază pe kilometru, înainte de factori și suprataxe.', 'Base price per kilometre, before modifiers and surcharges.', 'Basisprijs per kilometer, vóór factoren en toeslagen.', 'Grundpreis pro Kilometer, vor Faktoren und Zuschlägen.', 'Prix de base au kilomètre, avant facteurs et suppléments.', 'Precio base por kilómetro, antes de factores y recargos.', 'Cena bazowa za kilometr, przed modyfikatorami i dopłatami.'],
  rule_default_margin_pct: ['Marjă implicită', 'Default margin', 'Standaardmarge', 'Standardmarge', 'Marge par défaut', 'Margen por defecto', 'Domyślna marża'],
  rule_default_margin_pct_hint: ['Marjă pe prețul de vânzare: preț = cost / (1 − marjă). Maxim 95%.', 'Margin on the selling price: price = cost / (1 − margin). Maximum 95%.', 'Marge op de verkoopprijs: prijs = kost / (1 − marge). Maximaal 95%.', 'Marge auf den Verkaufspreis: Preis = Kosten / (1 − Marge). Maximal 95%.', 'Marge sur le prix de vente : prix = coût / (1 − marge). Maximum 95 %.', 'Margen sobre el precio de venta: precio = coste / (1 − margen). Máximo 95%.', 'Marża na cenie sprzedaży: cena = koszt / (1 − marża). Maksimum 95%.'],
  rule_handling_fee: ['Cost manipulare', 'Handling fee', 'Afhandelingskosten', 'Abwicklungsgebühr', 'Frais de manutention', 'Tasa de manipulación', 'Opłata manipulacyjna'],
  rule_handling_fee_hint: ['Se adaugă o singură dată, doar tipurilor de transport bifate mai jos.', 'Added once, only for the transport types selected below.', 'Eén keer toegevoegd, alleen voor de hieronder gekozen transporttypen.', 'Einmalig, nur für die unten gewählten Transportarten.', 'Ajoutée une fois, uniquement pour les types sélectionnés ci-dessous.', 'Se añade una vez, solo a los tipos seleccionados abajo.', 'Dodawana raz, tylko dla wybranych poniżej typów transportu.'],
  rule_handling_applies_to: ['Manipulare se aplică la', 'Handling applies to', 'Afhandeling geldt voor', 'Abwicklung gilt für', 'Manutention applicable à', 'Manipulación aplicable a', 'Obsługa dotyczy'],
  rule_handling_applies_to_hint: ['Implicit doar grupaj. „Toate” este o opțiune explicită.', 'Groupage by default. “All” is an explicit choice.', 'Standaard alleen groepage. “Alle” is een expliciete keuze.', 'Standard nur Sammelgut. „Alle“ ist eine bewusste Wahl.', 'Groupage par défaut. « Tous » est un choix explicite.', 'Grupaje por defecto. «Todos» es una elección explícita.', 'Domyślnie tylko grupowanie. „Wszystkie” to świadomy wybór.'],
  rule_fuel_surcharge_pct: ['Supliment combustibil', 'Fuel surcharge', 'Brandstoftoeslag', 'Kraftstoffzuschlag', 'Supplément carburant', 'Suplemento de combustible', 'Dopłata paliwowa'],
  rule_fuel_surcharge_pct_hint: ['Procent aplicat doar pe componenta de transport, nu pe manipulare sau servicii.', 'Percentage applied to the transport component only, not to handling or services.', 'Percentage alleen op de transportcomponent, niet op afhandeling of diensten.', 'Prozentsatz nur auf die Transportkomponente, nicht auf Abwicklung oder Leistungen.', 'Pourcentage appliqué uniquement au transport, pas à la manutention ni aux services.', 'Porcentaje solo sobre el transporte, no sobre manipulación ni servicios.', 'Procent tylko od transportu, nie od obsługi ani usług.'],
  rule_weight_surcharge_pct: ['Supliment greutate', 'Weight surcharge', 'Gewichtstoeslag', 'Gewichtszuschlag', 'Supplément poids', 'Suplemento por peso', 'Dopłata za wagę'],
  rule_weight_surcharge_pct_hint: ['Procent aplicat doar pe transport, peste pragul de greutate.', 'Percentage applied to transport only, above the weight threshold.', 'Percentage alleen op transport, boven de gewichtsdrempel.', 'Prozentsatz nur auf Transport, über der Gewichtsschwelle.', 'Pourcentage appliqué au transport seul, au-delà du seuil de poids.', 'Porcentaje solo sobre transporte, por encima del umbral de peso.', 'Procent tylko od transportu, powyżej progu wagi.'],
  rule_weight_threshold_kg: ['Prag greutate', 'Weight threshold', 'Gewichtsdrempel', 'Gewichtsschwelle', 'Seuil de poids', 'Umbral de peso', 'Próg wagi'],
  rule_weight_threshold_kg_hint: ['Peste această greutate se aplică suplimentul procentual.', 'Above this weight the percentage surcharge applies.', 'Boven dit gewicht geldt de procentuele toeslag.', 'Über diesem Gewicht greift der prozentuale Zuschlag.', 'Au-delà de ce poids, le supplément en pourcentage s’applique.', 'Por encima de este peso se aplica el recargo porcentual.', 'Powyżej tej wagi naliczana jest dopłata procentowa.'],
  rule_pallet_factor_0_5: ['Factor 0–5 paleți', 'Factor 0–5 pallets', 'Factor 0–5 pallets', 'Faktor 0–5 Paletten', 'Facteur 0–5 palettes', 'Factor 0–5 palés', 'Współczynnik 0–5 palet'],
  rule_pallet_factor_0_5_hint: ['Procent din tariful de transport pentru volume mici (60 = 60%).', 'Percentage of the transport rate for small volumes (60 = 60%).', 'Percentage van het transporttarief voor kleine volumes (60 = 60%).', 'Prozentsatz des Transportsatzes für kleine Mengen (60 = 60 %).', 'Pourcentage du tarif de transport pour petits volumes (60 = 60 %).', 'Porcentaje de la tarifa de transporte para volúmenes pequeños (60 = 60%).', 'Procent stawki transportu dla małych wolumenów (60 = 60%).'],
  rule_pallet_factor_6_15: ['Factor 6–15 paleți', 'Factor 6–15 pallets', 'Factor 6–15 pallets', 'Faktor 6–15 Paletten', 'Facteur 6–15 palettes', 'Factor 6–15 palés', 'Współczynnik 6–15 palet'],
  rule_pallet_factor_6_15_hint: ['Procent din tariful de transport pentru volume medii.', 'Percentage of the transport rate for medium volumes.', 'Percentage van het transporttarief voor middelgrote volumes.', 'Prozentsatz des Transportsatzes für mittlere Mengen.', 'Pourcentage du tarif de transport pour volumes moyens.', 'Porcentaje de la tarifa para volúmenes medios.', 'Procent stawki transportu dla średnich wolumenów.'],
  rule_pallet_factor_16_33: ['Factor 16–33 paleți', 'Factor 16–33 pallets', 'Factor 16–33 pallets', 'Faktor 16–33 Paletten', 'Facteur 16–33 palettes', 'Factor 16–33 palés', 'Współczynnik 16–33 palet'],
  rule_pallet_factor_16_33_hint: ['Procent din tariful de transport pentru camion complet (100 = fără reducere).', 'Percentage of the transport rate for a full truck (100 = no discount).', 'Percentage van het transporttarief voor een volledige vrachtwagen (100 = geen korting).', 'Prozentsatz des Transportsatzes für Komplettladung (100 = kein Rabatt).', 'Pourcentage du tarif pour camion complet (100 = sans remise).', 'Porcentaje de la tarifa para camión completo (100 = sin descuento).', 'Procent stawki dla pełnej ciężarówki (100 = bez rabatu).'],
  rule_adr_fee: ['Supliment ADR', 'ADR surcharge', 'ADR-toeslag', 'ADR-Zuschlag', 'Supplément ADR', 'Recargo ADR', 'Dopłata ADR'],
  rule_adr_fee_hint: ['Sumă fixă, doar când transportul este marcat ADR.', 'Flat amount, only when the trip is marked ADR.', 'Vast bedrag, alleen als de rit als ADR is gemarkeerd.', 'Festbetrag, nur wenn die Fahrt als ADR markiert ist.', 'Montant fixe, uniquement si le transport est marqué ADR.', 'Importe fijo, solo si el transporte está marcado ADR.', 'Kwota stała, tylko gdy transport oznaczony jest jako ADR.'],
  rule_frigo_fee: ['Supliment frigorific', 'Refrigeration surcharge', 'Koeltoeslag', 'Kühlzuschlag', 'Supplément frigorifique', 'Recargo frigorífico', 'Dopłata chłodnicza'],
  rule_frigo_fee_hint: ['Sumă fixă, doar când transportul este frigorific.', 'Flat amount, only for refrigerated transport.', 'Vast bedrag, alleen bij koeltransport.', 'Festbetrag, nur bei Kühltransport.', 'Montant fixe, uniquement pour le transport frigorifique.', 'Importe fijo, solo para transporte frigorífico.', 'Kwota stała, tylko dla transportu chłodniczego.'],
  rule_urgent_fee: ['Supliment urgent', 'Urgent surcharge', 'Spoedtoeslag', 'Express-Zuschlag', 'Supplément urgent', 'Recargo urgente', 'Dopłata pilne'],
  rule_urgent_fee_hint: ['Sumă fixă, doar când cursa este marcată urgentă.', 'Flat amount, only when the trip is marked urgent.', 'Vast bedrag, alleen als de rit als spoed is gemarkeerd.', 'Festbetrag, nur wenn die Fahrt als Express markiert ist.', 'Montant fixe, uniquement si la course est urgente.', 'Importe fijo, solo si el viaje es urgente.', 'Kwota stała, tylko gdy kurs oznaczony jako pilny.'],
  rule_tail_lift_fee: ['Supliment platformă hidraulică', 'Tail-lift surcharge', 'Laadklep-toeslag', 'Ladebordwand-Zuschlag', 'Supplément hayon', 'Recargo trampilla', 'Dopłata za windę'],
  rule_tail_lift_fee_hint: ['Sumă fixă, doar când este cerută platforma hidraulică.', 'Flat amount, only when a tail lift is requested.', 'Vast bedrag, alleen als een laadklep is aangevraagd.', 'Festbetrag, nur wenn eine Ladebordwand angefordert ist.', 'Montant fixe, uniquement si un hayon est demandé.', 'Importe fijo, solo si se solicita trampilla.', 'Kwota stała, tylko gdy wymagana jest winda.'],
  rule_night_fee: ['Supliment noapte', 'Night surcharge', 'Nachttoeslag', 'Nachtzuschlag', 'Supplément de nuit', 'Recargo nocturno', 'Dopłata nocna'],
  rule_night_fee_hint: ['Sumă fixă, doar când cursa este marcată nocturnă.', 'Flat amount, only when the trip is marked as night.', 'Vast bedrag, alleen als de rit als nacht is gemarkeerd.', 'Festbetrag, nur wenn die Fahrt als Nachtfahrt markiert ist.', 'Montant fixe, uniquement si la course est de nuit.', 'Importe fijo, solo si el viaje es nocturno.', 'Kwota stała, tylko gdy kurs oznaczony jako nocny.'],
  rule_weekend_fee: ['Supliment weekend', 'Weekend surcharge', 'Weekendtoeslag', 'Wochenendzuschlag', 'Supplément week-end', 'Recargo de fin de semana', 'Dopłata weekendowa'],
  rule_weekend_fee_hint: ['Sumă fixă, doar când cursa este marcată weekend.', 'Flat amount, only when the trip is marked as weekend.', 'Vast bedrag, alleen als de rit als weekend is gemarkeerd.', 'Festbetrag, nur wenn die Fahrt als Wochenende markiert ist.', 'Montant fixe, uniquement si la course est le week-end.', 'Importe fijo, solo si el viaje es de fin de semana.', 'Kwota stała, tylko gdy kurs oznaczony jako weekendowy.'],
  rule_holiday_fee: ['Supliment sărbători', 'Holiday surcharge', 'Feestdagtoeslag', 'Feiertagszuschlag', 'Supplément jours fériés', 'Recargo en festivos', 'Dopłata świąteczna'],
  rule_holiday_fee_hint: ['Sumă fixă, doar când cursa este marcată sărbătoare legală.', 'Flat amount, only when the trip is marked as a public holiday.', 'Vast bedrag, alleen als de rit als feestdag is gemarkeerd.', 'Festbetrag, nur wenn die Fahrt als Feiertag markiert ist.', 'Montant fixe, uniquement si la course tombe un jour férié.', 'Importe fijo, solo si el viaje es en festivo.', 'Kwota stała, tylko gdy kurs przypada w święto.'],
  rule_min_price_per_km: ['Prag minim €/km', 'Minimum €/km', 'Minimum €/km', 'Mindestpreis €/km', 'Minimum €/km', 'Mínimo €/km', 'Minimum €/km'],
  rule_min_price_per_km_hint: ['Prag pe prețul final, după toți modificatorii. Neconfigurat = inactiv (nu 0).', 'Floor on the final price, after every modifier. Unconfigured = inactive (not 0).', 'Ondergrens op de eindprijs, na alle factoren. Niet geconfigureerd = inactief (geen 0).', 'Untergrenze des Endpreises, nach allen Faktoren. Nicht konfiguriert = inaktiv (nicht 0).', 'Plancher du prix final, après tous les facteurs. Non configuré = inactif (pas 0).', 'Suelo del precio final, tras todos los factores. Sin configurar = inactivo (no 0).', 'Dolna granica ceny końcowej, po wszystkich modyfikatorach. Nieskonfigurowane = nieaktywne (nie 0).'],
  rule_min_trip_price: ['Preț minim cursă', 'Minimum trip price', 'Minimale ritprijs', 'Mindestfahrtpreis', 'Prix minimum par course', 'Precio mínimo por viaje', 'Minimalna cena kursu'],
  rule_min_trip_price_hint: ['Prag absolut pe prețul final; se aplică după factori și suprataxe.', 'Absolute floor on the final price; applied after modifiers and surcharges.', 'Absolute ondergrens op de eindprijs; na factoren en toeslagen.', 'Absolute Untergrenze des Endpreises; nach Faktoren und Zuschlägen.', 'Plancher absolu du prix final ; appliqué après facteurs et suppléments.', 'Suelo absoluto del precio final; tras factores y recargos.', 'Bezwzględna dolna granica ceny; po modyfikatorach i dopłatach.'],
  rule_quote_validity_days: ['Valabilitate ofertă', 'Offer validity', 'Geldigheid offerte', 'Angebotsgültigkeit', 'Validité de l’offre', 'Validez de la oferta', 'Ważność oferty'],
  rule_quote_validity_days_hint: ['Zile de valabilitate pentru ofertele emise.', 'Days an issued offer stays valid.', 'Dagen dat een offerte geldig blijft.', 'Tage, die ein Angebot gültig bleibt.', 'Jours de validité d’une offre émise.', 'Días de validez de una oferta emitida.', 'Dni ważności wysłanej oferty.'],
  rule_payment_terms_days: ['Termen de plată', 'Payment terms', 'Betalingstermijn', 'Zahlungsziel', 'Délai de paiement', 'Plazo de pago', 'Termin płatności'],
  rule_payment_terms_days_hint: ['Zile de plată afișate pe ofertă.', 'Payment days shown on the offer.', 'Betaaldagen op de offerte.', 'Zahlungstage auf dem Angebot.', 'Jours de paiement affichés sur l’offre.', 'Días de pago mostrados en la oferta.', 'Dni płatności na ofercie.'],
};

const INDEX: Record<Lang, number> = { ro: 0, en: 1, nl: 2, de: 3, fr: 4, es: 5, pl: 6 };

function normalizeLang(value: string | undefined): Lang {
  const key = String(value || 'en').slice(0, 2).toLowerCase() as Lang;
  return LANGS.includes(key) ? key : 'en';
}

/** Translate an engine key, with optional {placeholders}. */
export function pricingLabel(key: string, lang: string | undefined, vars?: Record<string, string | number>): string {
  const row = PRICING_I18N[key];
  if (!row) return key;
  let text = row[INDEX[normalizeLang(lang)]];
  for (const [name, value] of Object.entries(vars || {})) {
    text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

/** React helper: translates engine keys in the current interface language. */
export function usePricingLabel() {
  const { i18n } = useTranslation();
  return useCallback(
    (key: string, vars?: Record<string, string | number>) => pricingLabel(key, i18n.language, vars),
    [i18n.language],
  );
}
