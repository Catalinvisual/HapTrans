// Compact 7-language table for the manual "new quote request" form.
// Same shape as quickCalcI18n: one row per key, [ro, en, nl, de, fr, es, pl].
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

const LANGS = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;

type CompactRow = [string, string, string, string, string, string, string];

export const QUOTE_REQUEST: Record<string, CompactRow> = {
  new_quote: ['Ofertă nouă', 'New offer', 'Nieuwe offerte', 'Neues Angebot', 'Nouvelle offre', 'Nueva oferta', 'Nowa oferta'],
  new_quote_hint: [
    'Pregătește o ofertă pentru un client care întreabă la telefon sau pe e-mail.',
    'Prepare an offer for a client asking by phone or e-mail.',
    'Bereid een offerte voor voor een klant die telefonisch of per e-mail vraagt.',
    'Bereite ein Angebot für einen Kunden vor, der telefonisch oder per E-Mail anfragt.',
    'Préparez une offre pour un client qui demande par téléphone ou e-mail.',
    'Prepara una oferta para un cliente que pregunta por teléfono o correo.',
    'Przygotuj ofertę dla klienta pytającego telefonicznie lub e-mailem.',
  ],
  client_section: ['Client', 'Client', 'Klant', 'Kunde', 'Client', 'Cliente', 'Klient'],
  company: ['Companie', 'Company', 'Bedrijf', 'Firma', 'Société', 'Empresa', 'Firma'],
  contact_person: ['Persoană de contact', 'Contact person', 'Contactpersoon', 'Ansprechpartner', 'Personne de contact', 'Persona de contacto', 'Osoba kontaktowa'],
  phone: ['Telefon', 'Phone', 'Telefoon', 'Telefon', 'Téléphone', 'Teléfono', 'Telefon'],
  email: ['E-mail', 'E-mail', 'E-mail', 'E-Mail', 'E-mail', 'Correo', 'E-mail'],
  route_section: ['Rută', 'Route', 'Route', 'Route', 'Itinéraire', 'Ruta', 'Trasa'],
  loading: ['Încărcare', 'Loading', 'Laden', 'Verladung', 'Chargement', 'Carga', 'Załadunek'],
  unloading: ['Descărcare', 'Unloading', 'Lossen', 'Entladung', 'Déchargement', 'Descarga', 'Rozładunek'],
  loading_date: ['Data încărcării', 'Loading date', 'Laaddatum', 'Ladedatum', 'Date de chargement', 'Fecha de carga', 'Data załadunku'],
  unloading_date: ['Data descărcării', 'Unloading date', 'Losdatum', 'Entladedatum', 'Date de déchargement', 'Fecha de descarga', 'Data rozładunku'],
  cargo_section: ['Marfă', 'Cargo', 'Lading', 'Ladung', 'Marchandise', 'Mercancía', 'Ładunek'],
  cargo_type: ['Tip marfă', 'Cargo type', 'Ladingtype', 'Ladungsart', 'Type de marchandise', 'Tipo de mercancía', 'Rodzaj ładunku'],
  weight: ['Greutate (kg)', 'Weight (kg)', 'Gewicht (kg)', 'Gewicht (kg)', 'Poids (kg)', 'Peso (kg)', 'Waga (kg)'],
  pallets: ['Paleți', 'Pallets', 'Pallets', 'Paletten', 'Palettes', 'Palés', 'Palety'],
  volume: ['Volum (m³)', 'Volume (m³)', 'Volume (m³)', 'Volumen (m³)', 'Volume (m³)', 'Volumen (m³)', 'Objętość (m³)'],
  urgent: ['Urgent', 'Urgent', 'Spoed', 'Express', 'Urgent', 'Urgente', 'Pilne'],
  notes: ['Observații', 'Notes', 'Opmerkingen', 'Notizen', 'Remarques', 'Observaciones', 'Uwagi'],
  distance: ['Distanță (km)', 'Distance (km)', 'Afstand (km)', 'Entfernung (km)', 'Distance (km)', 'Distancia (km)', 'Dystans (km)'],
  distance_hint: [
    'lasă gol pentru calcul automat la salvare',
    'leave empty to calculate it on save',
    'leeg laten om bij opslaan te berekenen',
    'leer lassen, wird beim Speichern berechnet',
    'laisser vide pour un calcul à l’enregistrement',
    'dejar vacío para calcularlo al guardar',
    'pozostaw puste, aby obliczyć przy zapisie',
  ],
  create: ['Creează oferta', 'Create offer', 'Offerte aanmaken', 'Angebot erstellen', 'Créer l’offre', 'Crear oferta', 'Utwórz ofertę'],
  creating: ['Se creează…', 'Creating…', 'Aanmaken…', 'Wird erstellt…', 'Création…', 'Creando…', 'Tworzenie…'],
  cancel: ['Anulează', 'Cancel', 'Annuleren', 'Abbrechen', 'Annuler', 'Cancelar', 'Anuluj'],
  close: ['Închide', 'Close', 'Sluiten', 'Schließen', 'Fermer', 'Cerrar', 'Zamknij'],
  err_required: [
    'Completează adresa de încărcare și pe cea de descărcare.',
    'Fill in the loading and the unloading address.',
    'Vul het laad- en het losadres in.',
    'Lade- und Entladeadresse ausfüllen.',
    'Remplissez l’adresse de chargement et de déchargement.',
    'Completa la dirección de carga y la de descarga.',
    'Wypełnij adres załadunku i rozładunku.',
  ],
  err_email: [
    'Adresa de e-mail nu este validă.',
    'The e-mail address is not valid.',
    'Het e-mailadres is niet geldig.',
    'Die E-Mail-Adresse ist ungültig.',
    'L’adresse e-mail n’est pas valide.',
    'La dirección de correo no es válida.',
    'Adres e-mail jest nieprawidłowy.',
  ],
  err_create: [
    'Cererea nu a putut fi creată. Încearcă din nou.',
    'The request could not be created. Try again.',
    'De aanvraag kon niet worden aangemaakt. Probeer opnieuw.',
    'Die Anfrage konnte nicht erstellt werden. Erneut versuchen.',
    'La demande n’a pas pu être créée. Réessayez.',
    'No se pudo crear la solicitud. Inténtalo otra vez.',
    'Nie udało się utworzyć zapytania. Spróbuj ponownie.',
  ],
  created: [
    'Oferta a fost creată.',
    'Offer created.',
    'Offerte aangemaakt.',
    'Angebot erstellt.',
    'Offre créée.',
    'Oferta creada.',
    'Oferta utworzona.',
  ],
};

/**
 * The Quotes module (list + detail). Same compact shape, one row per key, so
 * every language always has the same labels.
 */
export const QUOTES_PAGE: Record<string, CompactRow> = {
  page_title: ['Oferte', 'Quotes', 'Offertes', 'Angebote', 'Offres', 'Ofertas', 'Oferty'],
  page_subtitle: ['Cereri de ofertă și oferte pregătite pentru clienți.', 'Quote requests and offers prepared for customers.', 'Offerteaanvragen en offertes voor klanten.', 'Angebotsanfragen und für Kunden vorbereitete Angebote.', 'Demandes d’offre et offres préparées pour les clients.', 'Solicitudes de oferta y ofertas preparadas para clientes.', 'Zapytania ofertowe i oferty przygotowane dla klientów.'],
  search_placeholder: ['Caută client sau rută', 'Search client or route', 'Zoek klant of route', 'Kunde oder Route suchen', 'Rechercher client ou trajet', 'Buscar cliente o ruta', 'Szukaj klienta lub trasy'],
  all_statuses: ['Toate', 'All', 'Alle', 'Alle', 'Toutes', 'Todas', 'Wszystkie'],
  st_new: ['Nouă', 'New', 'Nieuw', 'Neu', 'Nouvelle', 'Nueva', 'Nowa'],
  st_reviewing: ['În analiză', 'Reviewing', 'Beoordelen', 'In Prüfung', 'En révision', 'En revisión', 'W analizie'],
  st_contacted: ['Contactat', 'Contacted', 'Gecontacteerd', 'Kontaktiert', 'Contacté', 'Contactado', 'Skontaktowany'],
  st_quoted: ['Ofertată', 'Quoted', 'Geoffreerd', 'Angeboten', 'Offre envoyée', 'Ofertada', 'Zaoferowano'],
  st_accepted: ['Acceptată', 'Accepted', 'Geaccepteerd', 'Angenommen', 'Acceptée', 'Aceptada', 'Zaakceptowana'],
  st_rejected: ['Respinsă', 'Rejected', 'Geweigerd', 'Abgelehnt', 'Refusée', 'Rechazada', 'Odrzucona'],
  no_client: ['Client nespecificat', 'Client not specified', 'Klant niet opgegeven', 'Kunde nicht angegeben', 'Client non précisé', 'Cliente sin especificar', 'Nie podano klienta'],
  clear: ['Șterge filtrele', 'Clear filters', 'Filters wissen', 'Filter löschen', 'Effacer les filtres', 'Borrar filtros', 'Wyczyść filtry'],
  empty_list: ['Nicio ofertă pentru filtrele alese.', 'No quotes for these filters.', 'Geen offertes voor deze filters.', 'Keine Angebote für diese Filter.', 'Aucun devis pour ces filtres.', 'Ninguna oferta con estos filtros.', 'Brak ofert dla tych filtrów.'],
  empty_hint: ['Creează o ofertă nouă sau schimbă filtrele.', 'Create a new offer or change the filters.', 'Maak een nieuwe offerte of wijzig de filters.', 'Neues Angebot erstellen oder Filter ändern.', 'Créez une offre ou changez les filtres.', 'Crea una oferta o cambia los filtros.', 'Utwórz ofertę lub zmień filtry.'],
  select_quote: ['Selectează o ofertă', 'Select a quote', 'Selecteer een offerte', 'Angebot auswählen', 'Sélectionnez une offre', 'Selecciona una oferta', 'Wybierz ofertę'],
  select_quote_hint: ['Detaliile, prețul și PDF-ul apar aici.', 'Details, price and PDF appear here.', 'Details, prijs en pdf verschijnen hier.', 'Details, Preis und PDF erscheinen hier.', 'Les détails, le prix et le PDF apparaissent ici.', 'Aquí aparecen los detalles, el precio y el PDF.', 'Tutaj pojawią się szczegóły, cena i PDF.'],
  back: ['Toate ofertele', 'All quotes', 'Alle offertes', 'Alle Angebote', 'Toutes les offres', 'Todas las ofertas', 'Wszystkie oferty'],
  received: ['Primită', 'Received', 'Ontvangen', 'Erhalten', 'Reçue', 'Recibida', 'Otrzymano'],
  change_status: ['Schimbă statusul', 'Change status', 'Status wijzigen', 'Status ändern', 'Changer le statut', 'Cambiar estado', 'Zmień status'],
  convert_order: ['Creează comandă', 'Create order', 'Order aanmaken', 'Auftrag erstellen', 'Créer une commande', 'Crear pedido', 'Utwórz zamówienie'],
  route: ['Rută', 'Route', 'Route', 'Route', 'Itinéraire', 'Ruta', 'Trasa'],
  pickup: ['Încărcare', 'Pickup', 'Laden', 'Verladung', 'Chargement', 'Carga', 'Załadunek'],
  delivery: ['Livrare', 'Delivery', 'Lossen', 'Entladung', 'Livraison', 'Descarga', 'Rozładunek'],
  distance: ['Distanță', 'Distance', 'Afstand', 'Entfernung', 'Distance', 'Distancia', 'Dystans'],
  cargo: ['Marfă', 'Cargo', 'Lading', 'Ladung', 'Marchandise', 'Mercancía', 'Ładunek'],
  truck_type: ['Camion', 'Truck', 'Vrachtwagen', 'Lkw', 'Camion', 'Camión', 'Ciężarówka'],
  temperature: ['Temperatură', 'Temperature', 'Temperatuur', 'Temperatur', 'Température', 'Temperatura', 'Temperatura'],
  client: ['Client', 'Client', 'Klant', 'Kunde', 'Client', 'Cliente', 'Klient'],
  preference: ['Preferință', 'Preference', 'Voorkeur', 'Präferenz', 'Préférence', 'Preferencia', 'Preferencja'],
  notes: ['Observații', 'Notes', 'Opmerkingen', 'Notizen', 'Remarques', 'Observaciones', 'Uwagi'],
  attachment: ['Atașament', 'Attachment', 'Bijlage', 'Anhang', 'Pièce jointe', 'Adjunto', 'Załącznik'],
  open_file: ['Deschide', 'Open', 'Openen', 'Öffnen', 'Ouvrir', 'Abrir', 'Otwórz'],
  download_file: ['Descarcă', 'Download', 'Downloaden', 'Herunterladen', 'Télécharger', 'Descargar', 'Pobierz'],
  price: ['Preț', 'Price', 'Prijs', 'Preis', 'Prix', 'Precio', 'Cena'],
  price_missing: ['Neprețuit încă', 'Not priced yet', 'Nog geen prijs', 'Noch kein Preis', 'Pas encore chiffré', 'Sin precio aún', 'Jeszcze nie wyceniono'],
  price_missing_hint: ['Calculează prețul din motorul de tarifare.', 'Calculate the price from the pricing engine.', 'Bereken de prijs met de prijsmotor.', 'Preis über die Preis-Engine berechnen.', 'Calculez le prix avec le moteur de tarification.', 'Calcula el precio con el motor de tarifas.', 'Oblicz cenę w silniku wyceny.'],
  offer_doc: ['Document ofertă (PDF)', 'Offer document (PDF)', 'Offertedocument (pdf)', 'Angebotsdokument (PDF)', 'Document de l’offre (PDF)', 'Documento de la oferta (PDF)', 'Dokument oferty (PDF)'],
  offer_doc_ready: ['Ultima versiune e gata de trimis clientului.', 'The latest version is ready to send to the customer.', 'De nieuwste versie is klaar om naar de klant te sturen.', 'Die neueste Version ist bereit für den Kunden.', 'La dernière version est prête à être envoyée au client.', 'La última versión está lista para enviar al cliente.', 'Najnowsza wersja jest gotowa do wysłania klientowi.'],
  offer_doc_hint: ['Numărul e rezervat. Calculează prețul o dată, apoi editează oferta și regenerează PDF-ul oricând ai nevoie.', 'The number is reserved. Calculate the price once, then edit the offer and regenerate the PDF whenever you need.', 'Het nummer is gereserveerd. Bereken de prijs één keer en bewerk daarna de offerte; genereer de pdf wanneer nodig.', 'Die Nummer ist reserviert. Preis einmal berechnen, dann das Angebot bearbeiten und das PDF jederzeit neu erzeugen.', 'Le numéro est réservé. Calculez le prix une fois, puis modifiez l’offre et régénérez le PDF quand vous voulez.', 'El número está reservado. Calcula el precio una vez, edita la oferta y regenera el PDF cuando quieras.', 'Numer jest zarezerwowany. Oblicz cenę raz, edytuj ofertę i generuj PDF, kiedy potrzebujesz.'],
  pdf_download: ['Descarcă PDF', 'Download PDF', 'Pdf downloaden', 'PDF herunterladen', 'Télécharger le PDF', 'Descargar PDF', 'Pobierz PDF'],
  edit_offer: ['Editează oferta', 'Edit offer', 'Offerte bewerken', 'Angebot bearbeiten', 'Modifier l’offre', 'Editar la oferta', 'Edytuj ofertę'],
  delete_offer: ['Șterge oferta', 'Delete offer', 'Offerte verwijderen', 'Angebot löschen', 'Supprimer l’offre', 'Eliminar la oferta', 'Usuń ofertę'],
  delete_offer_msg: ['Oferta și toate versiunile ei se șterg definitiv. Continui?', 'The offer and all its versions are deleted permanently. Continue?', 'De offerte en alle versies worden definitief verwijderd. Doorgaan?', 'Das Angebot und alle Versionen werden endgültig gelöscht. Fortfahren?', 'L’offre et toutes ses versions sont supprimées définitivement. Continuer ?', 'La oferta y todas sus versiones se borran de forma permanente. ¿Continuar?', 'Oferta i wszystkie jej wersje zostaną trwale usunięte. Kontynuować?'],
  delete_offer_done: ['Oferta a fost ștearsă.', 'The offer was deleted.', 'De offerte is verwijderd.', 'Das Angebot wurde gelöscht.', 'L’offre a été supprimée.', 'La oferta se eliminó.', 'Oferta została usunięta.'],
  pdf_saving: ['Se salvează în HC-PDF…', 'Saving to HC-PDF…', 'Opslaan in HC-PDF…', 'Wird in HC-PDF gespeichert…', 'Enregistrement dans HC-PDF…', 'Guardando en HC-PDF…', 'Zapisywanie w HC-PDF…'],
  pdf_saved: ['Salvat în HC-PDF', 'Saved to HC-PDF', 'Opgeslagen in HC-PDF', 'In HC-PDF gespeichert', 'Enregistré dans HC-PDF', 'Guardado en HC-PDF', 'Zapisano w HC-PDF'],
  pdf_queued: ['PDF-ul este în coadă; worker-ul HC-PDF nu a confirmat încă salvarea.', 'The PDF is queued; the HC-PDF worker has not confirmed the save yet.', 'De pdf staat in de wachtrij; de HC-PDF-worker heeft het opslaan nog niet bevestigd.', 'Das PDF steht in der Warteschlange; der HC-PDF-Worker hat das Speichern noch nicht bestätigt.', 'Le PDF est en attente ; le worker HC-PDF n’a pas encore confirmé l’enregistrement.', 'El PDF está en cola; el worker de HC-PDF aún no confirmó el guardado.', 'PDF jest w kolejce; worker HC-PDF nie potwierdził jeszcze zapisu.'],
  pdf_failed: ['Salvarea în HC-PDF a eșuat.', 'Saving to HC-PDF failed.', 'Opslaan in HC-PDF is mislukt.', 'Speichern in HC-PDF fehlgeschlagen.', 'L’enregistrement dans HC-PDF a échoué.', 'Error al guardar en HC-PDF.', 'Zapis w HC-PDF nie powiódł się.'],
  pdf_preview: ['Previzualizează', 'Preview', 'Voorbeeld', 'Vorschau', 'Aperçu', 'Vista previa', 'Podgląd'],
  pdf_need_version: ['Creează o versiune mai jos pentru a genera PDF-ul.', 'Create a version below to generate the PDF.', 'Maak hieronder een versie om de pdf te genereren.', 'Erstellen Sie unten eine Version, um das PDF zu erzeugen.', 'Créez une version ci-dessous pour générer le PDF.', 'Crea una versión abajo para generar el PDF.', 'Utwórz wersję poniżej, aby wygenerować PDF.'],
  pdf_generate: ['Generează PDF', 'Generate PDF', 'Pdf genereren', 'PDF erzeugen', 'Générer le PDF', 'Generar PDF', 'Wygeneruj PDF'],
  offer_no: ['Nr. ofertă', 'Offer no.', 'Offertenr.', 'Angebotsnr.', 'N° d’offre', 'N.º de oferta', 'Nr oferty'],
  offer_revisions: ['Versiunile ofertei', 'Offer revisions', 'Offerteversies', 'Angebotsversionen', 'Versions de l’offre', 'Versiones de la oferta', 'Wersje oferty'],
  latest: ['Ultima versiune', 'Latest version', 'Nieuwste versie', 'Neueste Version', 'Dernière version', 'Última versión', 'Najnowsza wersja'],
  urgent: ['Urgent', 'Urgent', 'Spoed', 'Express', 'Urgent', 'Urgente', 'Pilne'],
  svc_adr: ['ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR', 'ADR'],
  svc_frigo: ['Frigo', 'Fridge', 'Koeling', 'Kühlung', 'Frigo', 'Frigorífico', 'Chłodnia'],
  svc_lift: ['Lift', 'Tail lift', 'Laadklep', 'Hebebühne', 'Hayon', 'Portón', 'Windy'],
  svc_night: ['Noapte', 'Night', 'Nacht', 'Nacht', 'Nuit', 'Noche', 'Noc'],
  svc_weekend: ['Weekend', 'Weekend', 'Weekend', 'Wochenende', 'Week-end', 'Fin de semana', 'Weekend'],
  svc_holiday: ['Sărbătoare', 'Holiday', 'Feestdag', 'Feiertag', 'Jour férié', 'Festivo', 'Święto'],
  count: ['oferte', 'quotes', 'offertes', 'Angebote', 'offres', 'ofertas', 'ofert'],
  loading: ['Se încarcă ofertele…', 'Loading quotes…', 'Offertes laden…', 'Angebote werden geladen…', 'Chargement des offres…', 'Cargando ofertas…', 'Ładowanie ofert…'],
  no_results: ['Niciun rezultat.', 'No results.', 'Geen resultaten.', 'Keine Ergebnisse.', 'Aucun résultat.', 'Sin resultados.', 'Brak wyników.'],
  reply_history: ['Răspunsuri trimise', 'Replies sent', 'Verzonden antwoorden', 'Gesendete Antworten', 'Réponses envoyées', 'Respuestas enviadas', 'Wysłane odpowiedzi'],
  reply: ['Răspunde', 'Reply', 'Beantwoorden', 'Antworten', 'Répondre', 'Responder', 'Odpowiedz'],
  price_eur: ['Preț (€)', 'Price (€)', 'Prijs (€)', 'Preis (€)', 'Prix (€)', 'Precio (€)', 'Cena (€)'],
  valid_until: ['Valabil până la', 'Valid until', 'Geldig tot', 'Gültig bis', 'Valable jusqu’au', 'Válida hasta', 'Ważna do'],
  send_reply: ['Trimite răspunsul', 'Send reply', 'Antwoord verzenden', 'Antwort senden', 'Envoyer la réponse', 'Enviar respuesta', 'Wyślij odpowiedź'],
  reply_message: ['Mesaj', 'Message', 'Bericht', 'Nachricht', 'Message', 'Mensaje', 'Wiadomość'],
  reply_sent: ['Răspuns trimis.', 'Reply sent.', 'Antwoord verzonden.', 'Antwort gesendet.', 'Réponse envoyée.', 'Respuesta enviada.', 'Odpowiedź wysłana.'],
};

/** Manual offer dialog: client picked from the TMS or typed by hand. */
export const QUOTE_DIALOG: Record<string, CompactRow> = {
  client_picker: ['Client din TMS', 'Client from the TMS', 'Klant uit de TMS', 'Kunde aus dem TMS', 'Client du TMS', 'Cliente del TMS', 'Klient z TMS'],
  client_picker_hint: ['Caută în clienții existenți sau scrie numele unui client nou.', 'Search existing clients or type a new client name.', 'Zoek in bestaande klanten of typ een nieuwe klantnaam.', 'In vorhandenen Kunden suchen oder neuen Kundennamen eingeben.', 'Cherchez parmi les clients existants ou saisissez un nouveau nom.', 'Busca clientes existentes o escribe uno nuevo.', 'Szukaj wśród istniejących klientów lub wpisz nowego.'],
  client_selected: ['Client selectat din TMS', 'Client selected from the TMS', 'Klant geselecteerd uit de TMS', 'Kunde aus dem TMS ausgewählt', 'Client sélectionné dans le TMS', 'Cliente seleccionado del TMS', 'Klient wybrany z TMS'],
  client_new: ['Client nou (scris manual)', 'New client (typed by hand)', 'Nieuwe klant (handmatig)', 'Neuer Kunde (manuell)', 'Nouveau client (saisi à la main)', 'Cliente nuevo (manual)', 'Nowy klient (ręcznie)'],
  client_clear: ['Scrie un client nou', 'Type a new client', 'Nieuwe klant invoeren', 'Neuen Kunden eingeben', 'Saisir un nouveau client', 'Escribir un cliente nuevo', 'Wpisz nowego klienta'],
  optional: ['opțional', 'optional', 'optioneel', 'optional', 'facultatif', 'opcional', 'opcjonalne'],
  contact_hint: ['Telefonul și e-mailul se pot completa și mai târziu.', 'Phone and e-mail can be filled in later.', 'Telefoon en e-mail kunnen later worden ingevuld.', 'Telefon und E-Mail können später ergänzt werden.', 'Le téléphone et l’e-mail peuvent être complétés plus tard.', 'El teléfono y el correo pueden completarse después.', 'Telefon i e-mail można uzupełnić później.'],
  no_client_match: ['Niciun client găsit — numele scris va fi folosit ca client nou.', 'No client found — the typed name is used as a new client.', 'Geen klant gevonden — de getypte naam geldt als nieuwe klant.', 'Kein Kunde gefunden — der eingegebene Name gilt als neuer Kunde.', 'Aucun client trouvé — le nom saisi sert de nouveau client.', 'Ningún cliente encontrado: el nombre escrito se usa como cliente nuevo.', 'Nie znaleziono klienta — wpisana nazwa będzie nowym klientem.'],
};

export function useQuoteRequestT() {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const index = Math.max(0, LANGS.indexOf(lang as (typeof LANGS)[number]));
  return useCallback(
    (key: string, fallback?: string): string => {
      const row = QUOTE_REQUEST[key];
      if (row) return row[index] || row[1] || fallback || key;
      return fallback || key;
    },
    [index],
  );
}

export function useQuotesPageT() {
  return useTableT(QUOTES_PAGE);
}

export function useQuoteDialogT() {
  return useTableT(QUOTE_DIALOG);
}

function useTableT(table: Record<string, CompactRow>) {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ro').substring(0, 2).toLowerCase();
  const index = Math.max(0, LANGS.indexOf(lang as (typeof LANGS)[number]));
  return useCallback(
    (key: string, fallback?: string): string => {
      const row = table[key];
      if (row) return row[index] || row[1] || fallback || key;
      return fallback || key;
    },
    [table, index],
  );
}
