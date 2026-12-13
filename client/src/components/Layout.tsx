import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useState, useEffect, useRef } from 'react';
import { formatDate } from '../lib/dateUtils';
import Sidebar from './Sidebar';
import LanguageDropdown from './LanguageDropdown';
import { useAuthStore, SESSION_EXPIRES_KEY } from '../store/authStore';
import { Bell, LogOut, CheckCheck, FileText, MessageSquare, Truck, AlertTriangle, Menu, Keyboard, Search, Download, Moon, Sun, BellRing, Box, Globe, Container, Banknote, Wallet, BookOpen, Leaf } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { newQuotesStore, useNewQuotesCount } from '../lib/newQuotesStore';
import { useShortcuts } from '../hooks/useShortcuts';
import { runPageQuickCommand } from '../lib/quickCommand';
import { stopFieldNavigation } from '../lib/fieldNavigation';
import { translateCountryNames } from '../lib/notificationText';
import ShortcutsHelpModal from './ShortcutsHelpModal';
import GlobalSearchModal from './GlobalSearchModal';
import AgendaButton from './agenda/AgendaButton';
import ConfirmModal from './ConfirmModal';
import KeyboardCursor from './KeyboardCursor';
import { navItems, filterNavItems, canSection, canModule } from '../lib/navPermissions';
import { getRealtimeSocket } from '../lib/realtime';
import PasswordRenewalSheet from './password/PasswordRenewalSheet';

let deferredPrompt: any = null;
let installPromptListeners: Function[] = [];
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installPromptListeners.forEach(listener => listener(e));
  });
}

const PAGE_TITLES: Record<string, Record<string, string>> = {
  '/dashboard': { ro: 'Panou de Control', en: 'Dashboard', nl: 'Dashboard', de: 'Dashboard', fr: 'Tableau de bord', es: 'Panel de control', pl: 'Pulpit' },
  '/trips': { ro: 'Curse', en: 'Trips', nl: 'Ritten', de: 'Fahrten', fr: 'Trajets', es: 'Viajes', pl: 'Trasy' },
  '/orders': { ro: 'Comenzi', en: 'Orders', nl: 'Bestellingen', de: 'Bestellungen', fr: 'Commandes', es: 'Pedidos', pl: 'Zlecenia' },
  '/trucks': { ro: 'Camioane', en: 'Trucks', nl: 'Vrachtwagens', de: 'Lkw', fr: 'Camions', es: 'Camiones', pl: 'Ciężarówki' },
  '/trailers': { ro: 'Remorci', en: 'Trailers', nl: 'Aanhangwagens', de: 'Auflieger', fr: 'Remorques', es: 'Remolques', pl: 'Naczepy' },
  '/drivers': { ro: 'Șoferi', en: 'Drivers', nl: 'Chauffeurs', de: 'Fahrer', fr: 'Chauffeurs', es: 'Conductores', pl: 'Kierowcy' },
  '/clients': { ro: 'Clienți', en: 'Clients', nl: 'Klanten', de: 'Kunden', fr: 'Clients', es: 'Clientes', pl: 'Klienci' },
  '/map': { ro: 'Hartă Live', en: 'Live Map', nl: 'Live Kaart', de: 'Live-Karte', fr: 'Carte en direct', es: 'Mapa en vivo', pl: 'Mapa na żywo' },
  '/tracking': { ro: 'Urmărire Live', en: 'Live Tracking', nl: 'Live Tracking', de: 'Live-Verfolgung', fr: 'Suivi en direct', es: 'Seguimiento en vivo', pl: 'Śledzenie na żywo' },
  '/track': { ro: 'Urmărire Live', en: 'Live Tracking', nl: 'Live Tracking', de: 'Live-Verfolgung', fr: 'Suivi en direct', es: 'Seguimiento en vivo', pl: 'Śledzenie na żywo' },
  '/documents': { ro: 'Documente', en: 'Documents', nl: 'Documenten', de: 'Dokumente', fr: 'Documents', es: 'Documentos', pl: 'Dokumenty' },
  '/invoices': { ro: 'Facturi', en: 'Invoices', nl: 'Facturen', de: 'Rechnungen', fr: 'Factures', es: 'Facturas', pl: 'Faktury' },
  '/financial': { ro: 'Financiar', en: 'Financial', nl: 'Financieel', de: 'Finanzen', fr: 'Financier', es: 'Finanzas', pl: 'Finanse' },
  '/reports': { ro: 'Rapoarte', en: 'Reports', nl: 'Rapporten', de: 'Berichte', fr: 'Rapports', es: 'Informes', pl: 'Raporty' },
  '/fleet': { ro: 'Flotă & Echipamente', en: 'Fleet & Equipment', nl: 'Vloot & Uitrusting', de: 'Flotte & Ausrüstung', fr: 'Flotte & Équipements', es: 'Flota y Equipos', pl: 'Flota i Wyposażenie' },
  '/payroll': { ro: 'Salarizare & Decontări', en: 'Payroll & Settlements', nl: 'Salarissen & Afrekeningen', de: 'Lohn & Abrechnungen', fr: 'Paie & Règlements', es: 'Nóminas y Liquidaciones', pl: 'Płace i Rozliczenia' },
  '/eu-transit': { ro: 'Tranzit UE & Cabotaj', en: 'EU Transit & Cabotage', nl: 'EU-Transit & Cabotage', de: 'EU-Transit & Kabotage', fr: 'Transit UE & Cabotage', es: 'Tránsito UE y Cabotaje', pl: 'Tranzyt UE i Kabotaż' },
  '/settlements': { ro: 'Decontări', en: 'Settlements', nl: 'Verrekeningen', de: 'Abrechnungen', fr: 'Règlements', es: 'Liquidaciones', pl: 'Rozliczenia' },
  '/ifta': { ro: 'Raport IFTA', en: 'IFTA Report', nl: 'IFTA-Rapport', de: 'IFTA-Bericht', fr: 'Rapport IFTA', es: 'Informe IFTA', pl: 'Raport IFTA' },
  '/maintenance': { ro: 'Mentenanță', en: 'Maintenance', nl: 'Onderhoud', de: 'Wartung', fr: 'Maintenance', es: 'Mantenimiento', pl: 'Konserwacja' },
  '/expenses': { ro: 'Cheltuieli', en: 'Expenses', nl: 'Uitgaven', de: 'Ausgaben', fr: 'Dépenses', es: 'Gastos', pl: 'Wydatki' },
  '/settings': { ro: 'Setări', en: 'Settings', nl: 'Instellingen', de: 'Einstellungen', fr: 'Paramètres', es: 'Configuración', pl: 'Ustawienia' },
  '/users': { ro: 'Utilizatori', en: 'Users', nl: 'Gebruikers', de: 'Benutzer', fr: 'Utilisateurs', es: 'Usuarios', pl: 'Użytkownicy' },
  '/planning': { ro: 'Planificare', en: 'Planning', nl: 'Planning', de: 'Planung', fr: 'Planification', es: 'Planificación', pl: 'Planowanie' },
  '/telematics': { ro: 'Telematică & Dispozitive', en: 'Telematics Hub', nl: 'Telematicahub', de: 'Telematik-Hub', fr: 'Hub Télématique', es: 'Centro Telemático', pl: 'Centrum Telematyki' },
  '/tachograph': { ro: 'Monitorizare Tahograf', en: 'Tachograph Live', nl: 'Tachograaf Live', de: 'Tachograph Live', fr: 'Tachygraphe en direct', es: 'Tacógrafo en vivo', pl: 'Tachograf na żywo' },
  '/telematics/simulator': { ro: 'Simulator Telematică', en: 'Telematics Simulator', nl: 'Telematicasimulator', de: 'Telematik-Simulator', fr: 'Simulateur Télématique', es: 'Simulador Telemático', pl: 'Symulator Telematyki' },
  '/chat': { ro: 'Chat Dispecerat', en: 'Dispatch Chat', nl: 'Dispatch Chat', de: 'Disponenten-Chat', fr: 'Chat de répartition', es: 'Chat de despacho', pl: 'Czat dyspozytorski' },
  '/website-cms': { ro: 'Conținut Website', en: 'Website Content', nl: 'Website Content', de: 'Website-Inhalt', fr: 'Contenu du site', es: 'Contenido del sitio', pl: 'Treść strony' },
  '/website-quotes': { ro: 'Oferte', en: 'Quotes', nl: 'Offertes', de: 'Angebote', fr: 'Offres', es: 'Presupuestos', pl: 'Oferty' },
};

// Shared AudioContext to safely handle sound notifications only after user interaction
let sharedAudioCtx: AudioContext | null = null;
let userHasInteracted = false;

if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    userHasInteracted = true;
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
}

const getAudioContext = () => {
  try {
    if (!userHasInteracted) return null;
    if (!sharedAudioCtx && typeof window !== 'undefined') {
      // @ts-ignore
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        sharedAudioCtx = new AudioContextClass();
      }
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch (e) {
    return null;
  }
};

const formatNotification = (n: any, lang: string, t: any) => {
  if (!n) return { title: '', message: '' };
  let title = n.title || '';
  let message = n.message || '';

  // --- 1. TRANSLATE TITLE ---
  if (title === 'notif_trip_title' || title === 'Actualizare Status Cursă') {
    if (lang === 'ro') title = 'Actualizare Status Cursă';
    else if (lang === 'en') title = 'Trip Status Update';
    else if (lang === 'nl') title = 'Ritstatus Update';
    else if (lang === 'de') title = 'Fahrtstatus Aktualisierung';
    else if (lang === 'fr') title = 'Mise à jour du statut du trajet';
    else if (lang === 'es') title = 'Actualización del estado del viaje';
    else if (lang === 'pl') title = 'Aktualizacja statusu trasy';
    else title = 'Trip Status Update';
  } else if (title.startsWith('notif_')) {
    title = t(title) || title;
  } else if (title === 'Document Expirat / Expiră Curând' || title === 'Document Expiring Soon' || title === 'notif_doc_expiring_title') {
    if (lang === 'ro') title = 'Document Expiră Curând';
    else if (lang === 'en') title = 'Document Expiring Soon';
    else if (lang === 'nl') title = 'Document Verloopt Binnenkort';
    else if (lang === 'de') title = 'Dokument läuft bald ab';
    else if (lang === 'fr') title = 'Document expirant bientôt';
    else if (lang === 'es') title = 'El documento caduca pronto';
    else if (lang === 'pl') title = 'Dokument wkrótce wygasa';
    else title = 'Document Expiring Soon';
  } else if (title === 'Întârziat') {
    if (lang === 'ro') title = 'Cursă Întârziată';
    else if (lang === 'en') title = 'Trip Delayed';
    else if (lang === 'nl') title = 'Rit Vertraagd';
    else if (lang === 'de') title = 'Fahrt Verspätet';
    else if (lang === 'fr') title = 'Trajet Retardé';
    else if (lang === 'es') title = 'Viaje retrasado';
    else if (lang === 'pl') title = 'Trasa opóźniona';
    else title = 'Trip Delayed';
  } else if (title === 'Risc Întârziere') {
    if (lang === 'ro') title = 'Risc Întârziere Cursă';
    else if (lang === 'en') title = 'Trip Delay Risk';
    else if (lang === 'nl') title = 'Risico op Vertraging';
    else if (lang === 'de') title = 'Risiko von Verspätung';
    else if (lang === 'fr') title = 'Risque de Retard';
    else if (lang === 'es') title = 'Riesgo de retraso';
    else if (lang === 'pl') title = 'Ryzyko opóźnienia';
    else title = 'Trip Delay Risk';
  } else if (title === 'Factură draft veche (7+ zile)') {
    if (lang === 'ro') title = 'Factură Provizorie (7+ zile)';
    else if (lang === 'en') title = 'Draft Invoice (7+ days)';
    else if (lang === 'nl') title = 'Conceptfactuur (7+ dagen)';
    else if (lang === 'de') title = 'Entwurfsrechnung (7+ Tage)';
    else if (lang === 'fr') title = 'Facture brouillon (7+ jours)';
    else if (lang === 'es') title = 'Factura borrador (7+ días)';
    else if (lang === 'pl') title = 'Wersja robocza faktury (7+ dni)';
    else title = 'Draft Invoice (7+ days)';
  } else if (title === 'Factură draft uitată (3 zile)') {
    if (lang === 'ro') title = 'Factură Provizorie (3 zile)';
    else if (lang === 'en') title = 'Draft Invoice (3 days)';
    else if (lang === 'nl') title = 'Conceptfactuur (3 dagen)';
    else if (lang === 'de') title = 'Entwurfsrechnung (3 Tage)';
    else if (lang === 'fr') title = 'Facture Brouillon (3 jours)';
    else if (lang === 'es') title = 'Factura borrador (3 días)';
    else if (lang === 'pl') title = 'Wersja robocza faktury (3 dni)';
    else title = 'Draft Invoice (3 days)';
  } else if (title.includes('Document Nou de la')) {
    const parts = title.split(':');
    const name = parts.length > 1 ? parts[1].trim() : '';
    if (lang === 'ro') title = `Document Nou • ${name}`;
    else if (lang === 'en') title = `New Document • ${name}`;
    else if (lang === 'nl') title = `Nieuw Document • ${name}`;
    else if (lang === 'de') title = `Neues Dokument • ${name}`;
    else if (lang === 'fr') title = `Nouveau Document • ${name}`;
    else if (lang === 'es') title = `Nuevo documento • ${name}`;
    else if (lang === 'pl') title = `Nowy dokument • ${name}`;
    else title = `New Document • ${name}`;
  } else if (title.includes('Mesaj de la')) {
    const parts = title.split(':');
    const name = parts.length > 1 ? parts[1].trim() : '';
    if (lang === 'ro') title = `Mesaj Nou • ${name}`;
    else if (lang === 'en') title = `New Message • ${name}`;
    else if (lang === 'nl') title = `Nieuw Bericht • ${name}`;
    else if (lang === 'de') title = `Neue Nachricht • ${name}`;
    else if (lang === 'fr') title = `Nouveau Message • ${name}`;
    else if (lang === 'es') title = `Nuevo mensaje • ${name}`;
    else if (lang === 'pl') title = `Nowa wiadomość • ${name}`;
    else title = `New Message • ${name}`;
  } else if (title.startsWith('Status Cursă:')) {
    const statusPart = title.replace('Status Cursă:', '').trim();
    if (lang === 'ro') title = `Actualizare Cursă • ${statusPart}`;
    else if (lang === 'en') title = `Trip Update • ${statusPart}`;
    else if (lang === 'nl') title = `Rit Update • ${statusPart}`;
    else if (lang === 'de') title = `Fahrt Update • ${statusPart}`;
    else if (lang === 'fr') title = `Mise à jour du Trajet • ${statusPart}`;
    else if (lang === 'es') title = `Actualización del viaje • ${statusPart}`;
    else if (lang === 'pl') title = `Aktualizacja trasy • ${statusPart}`;
    else title = `Trip Update • ${statusPart}`;
  }

  // --- 2. TRANSLATE MESSAGE ---
  if (message) {
    const docLabels: Record<string, [string, string, string]> = {
      ro: ['Permis de Conducere', 'Aviz Medical', 'Card Tahograf'],
      en: ['Driver License', 'Medical Certificate', 'Tachograph Card'],
      nl: ['Rijbewijs', 'Medische Verklaring', 'Bestuurderskaart'],
      de: ['Führerschein', 'Ärztliches Gutachten', 'Fahrerkarte'],
      fr: ['Permis de conduire', 'Certificat médical', 'Carte de tachygraphe'],
      es: ['Permiso de conducir', 'Certificado médico', 'Tarjeta de tacógrafo'],
      pl: ['Prawo jazdy', 'Orzeczenie lekarskie', 'Karta kierowcy'],
    };
    const [permisText, medicalText, tachoText] = docLabels[lang] || docLabels.en;
    
    message = message.replace('Permis', permisText)
                     .replace('Aviz Medical', medicalText)
                     .replace('Card Tahograf', tachoText);
  }

  if (n.type === 'document' && message?.includes('|||')) {
    const [docType, tripId] = message.split('|||');
    const cleanTripId = tripId.length > 20 ? tripId.slice(0, 8).toUpperCase() : tripId;
    if (lang === 'ro') message = `Document nou (${docType}) pentru cursa #${cleanTripId}`;
    else if (lang === 'en') message = `New document (${docType}) for trip #${cleanTripId}`;
    else if (lang === 'nl') message = `Nieuw document (${docType}) voor rit #${cleanTripId}`;
    else if (lang === 'de') message = `Neues Dokument (${docType}) für Fahrt #${cleanTripId}`;
    else if (lang === 'fr') message = `Nouveau document (${docType}) pour le trajet #${cleanTripId}`;
    else if (lang === 'es') message = `Nuevo documento (${docType}) para el viaje #${cleanTripId}`;
    else if (lang === 'pl') message = `Nowy dokument (${docType}) dla trasy #${cleanTripId}`;
    else message = `New document (${docType}) for trip #${cleanTripId}`;
  } else if (n.type === 'document' && message?.includes('Fișier') && message?.includes('încărcat pentru Cursa:')) {
    const match = message.match(/Fișier (.*?) încărcat pentru Cursa: (.*)/);
    if (match) {
      const docType = match[1];
      const tripRef = match[2];
      if (lang === 'ro') message = `Fișier ${docType} încărcat (Cursa: ${tripRef})`;
      else if (lang === 'en') message = `${docType} file uploaded (Trip: ${tripRef})`;
      else if (lang === 'nl') message = `${docType} bestand geüpload (Rit: ${tripRef})`;
      else if (lang === 'de') message = `${docType}-Datei hochgeladen (Fahrt: ${tripRef})`;
      else if (lang === 'fr') message = `Fichier ${docType} téléversé (Course: ${tripRef})`;
      else if (lang === 'es') message = `Archivo ${docType} subido (Viaje: ${tripRef})`;
      else if (lang === 'pl') message = `Przesłano plik ${docType} (Trasa: ${tripRef})`;
      else message = `${docType} file uploaded (Trip: ${tripRef})`;
    }
  } else if (n.type === 'chat' && message?.includes('(Cursa:')) {
    const parts = message.split('(Cursa:');
    const msgText = parts[0].trim();
    const tripRef = parts[1].replace(')', '').trim();
    if (lang === 'ro') message = `${msgText} (Cursa: ${tripRef})`;
    else if (lang === 'en') message = `${msgText} (Trip: ${tripRef})`;
    else if (lang === 'nl') message = `${msgText} (Rit: ${tripRef})`;
    else if (lang === 'de') message = `${msgText} (Fahrt: ${tripRef})`;
    else if (lang === 'fr') message = `${msgText} (Course: ${tripRef})`;
    else if (lang === 'es') message = `${msgText} (Viaje: ${tripRef})`;
    else if (lang === 'pl') message = `${msgText} (Trasa: ${tripRef})`;
    else message = `${msgText} (Trip: ${tripRef})`;
  } else if (n.type === 'trip' && message?.includes('|||')) {
    const parts = message.split('|||');
    const tripId = parts[0];
    const cleanTripId = tripId.length > 20 ? tripId.slice(0, 8).toUpperCase() : tripId;
    const status = parts[1];
    const pickup = parts[2] || '';
    const dropoff = parts[3] || '';
    
    const statusMap: Record<string, Record<string, string>> = {
      pending: { ro: 'În Așteptare', en: 'Pending', nl: 'In Afwachting', de: 'Ausstehend', fr: 'En attente', es: 'Pendiente', pl: 'Oczekująca' },
      confirmed: { ro: 'Confirmată', en: 'Confirmed', nl: 'Bevestigd', de: 'Bestätigt', fr: 'Confirmé', es: 'Confirmada', pl: 'Potwierdzona' },
      loading: { ro: 'La încărcare', en: 'Loading', nl: 'Aan het laden', de: 'Wird geladen', fr: 'En chargement', es: 'Cargando', pl: 'Ładowanie' },
      in_progress: { ro: 'În desfășurare', en: 'In Progress', nl: 'Onderweg', de: 'Im Gange', fr: 'En cours', es: 'En curso', pl: 'W trakcie' },
      completed: { ro: 'Finalizată', en: 'Completed', nl: 'Voltooid', de: 'Abgeschlossen', fr: 'Terminé', es: 'Completada', pl: 'Zakończona' },
      cancelled: { ro: 'Anulată', en: 'Cancelled', nl: 'Geannuleerd', de: 'Abgebrochen', fr: 'Annulé', es: 'Cancelada', pl: 'Anulowana' },
      delayed: { ro: 'Întârziată', en: 'Delayed', nl: 'Vertraagd', de: 'Verspätet', fr: 'Retardé', es: 'Retrasada', pl: 'Opóźniona' },
      active: { ro: 'Activă', en: 'Active', nl: 'Actief', de: 'Aktiv', fr: 'Actif', es: 'Activa', pl: 'Aktywna' },
    };

    const cleanStatus = status.toLowerCase().trim();
    let translatedStatus = statusMap[cleanStatus]?.[lang];
    if (!translatedStatus) {
      const tVal = t(`notif_status_${status}`);
      translatedStatus = tVal.startsWith('notif_') ? status : tVal;
    }

    if (pickup && dropoff) {
      const routeText = `${pickup} → ${dropoff}`;
      if (lang === 'ro') message = `Cursa ${routeText} a fost schimbată în: ${translatedStatus}`;
      else if (lang === 'en') message = `Trip ${routeText} has been changed to: ${translatedStatus}`;
      else if (lang === 'nl') message = `Rit ${routeText} is gewijzigd naar: ${translatedStatus}`;
      else if (lang === 'de') message = `Fahrt ${routeText} wurde geändert in: ${translatedStatus}`;
      else if (lang === 'fr') message = `Trajet ${routeText} a été changé en: ${translatedStatus}`;
      else if (lang === 'es') message = `El viaje ${routeText} ha cambiado a: ${translatedStatus}`;
      else if (lang === 'pl') message = `Trasa ${routeText} została zmieniona na: ${translatedStatus}`;
      else message = `Trip ${routeText} has been changed to: ${translatedStatus}`;
    } else {
      if (lang === 'ro') message = `Cursa #${cleanTripId} a fost schimbată în: ${translatedStatus}`;
      else if (lang === 'en') message = `Trip #${cleanTripId} has been changed to: ${translatedStatus}`;
      else if (lang === 'nl') message = `Rit #${cleanTripId} is gewijzigd naar: ${translatedStatus}`;
      else if (lang === 'de') message = `Fahrt #${cleanTripId} wurde geändert in: ${translatedStatus}`;
      else if (lang === 'fr') message = `Trajet #${cleanTripId} a été changé en: ${translatedStatus}`;
      else if (lang === 'es') message = `El viaje #${cleanTripId} ha cambiado a: ${translatedStatus}`;
      else if (lang === 'pl') message = `Trasa #${cleanTripId} została zmieniona na: ${translatedStatus}`;
      else message = `Trip #${cleanTripId} has been changed to: ${translatedStatus}`;
    }
  } else if (n.type === 'trip' && message?.includes('a fost schimbată în statusul:')) {
    const match = message.match(/Cursa (.*?) a fost schimbată în statusul: (.*?) de către (.*)/);
    if (match) {
      const tripRef = match[1];
      const rawStatus = match[2];
      const driverName = match[3];
      
      const statusMap: Record<string, Record<string, string>> = {
        pending: { ro: 'În Așteptare', en: 'Pending', nl: 'In Afwachting', de: 'Ausstehend', fr: 'En attente', es: 'Pendiente', pl: 'Oczekująca' },
        confirmed: { ro: 'Confirmată', en: 'Confirmed', nl: 'Bevestigd', de: 'Bestätigt', fr: 'Confirmé', es: 'Confirmada', pl: 'Potwierdzona' },
        loading: { ro: 'La încărcare', en: 'Loading', nl: 'Aan het laden', de: 'Wird geladen', fr: 'En chargement', es: 'Cargando', pl: 'Ładowanie' },
        in_progress: { ro: 'În desfășurare', en: 'In Progress', nl: 'Onderweg', de: 'Im Gange', fr: 'En cours', es: 'En curso', pl: 'W trakcie' },
        completed: { ro: 'Finalizată', en: 'Completed', nl: 'Voltooid', de: 'Abgeschlossen', fr: 'Terminé', es: 'Completada', pl: 'Zakończona' },
        cancelled: { ro: 'Anulată', en: 'Cancelled', nl: 'Geannuleerd', de: 'Abgebrochen', fr: 'Annulé', es: 'Cancelada', pl: 'Anulowana' },
        delayed: { ro: 'Întârziată', en: 'Delayed', nl: 'Vertraagd', de: 'Verspätet', fr: 'Retardé', es: 'Retrasada', pl: 'Opóźniona' },
        active: { ro: 'Activă', en: 'Active', nl: 'Actief', de: 'Aktiv', fr: 'Actif', es: 'Activa', pl: 'Aktywna' },
      };

      let cleanKey = rawStatus.toLowerCase().replace(/\(.*?\)/g, '').trim();
      if (cleanKey.includes('pending') || cleanKey.includes('așteptare')) cleanKey = 'pending';
      else if (cleanKey.includes('confirm')) cleanKey = 'confirmed';
      else if (cleanKey.includes('load') || cleanKey.includes('încărcare')) cleanKey = 'loading';
      else if (cleanKey.includes('progress') || cleanKey.includes('desfășurare')) cleanKey = 'in_progress';
      else if (cleanKey.includes('complet') || cleanKey.includes('finalizat')) cleanKey = 'completed';
      else if (cleanKey.includes('cancel') || cleanKey.includes('anulat')) cleanKey = 'cancelled';
      else if (cleanKey.includes('delay') || cleanKey.includes('întârziat')) cleanKey = 'delayed';
      
      const statusPart = statusMap[cleanKey]?.[lang] || rawStatus;

      if (lang === 'ro') message = `Cursa ${tripRef} a devenit: ${statusPart} (${driverName})`;
      else if (lang === 'en') message = `Trip ${tripRef} is now: ${statusPart} (${driverName})`;
      else if (lang === 'nl') message = `Rit ${tripRef} is nu: ${statusPart} (${driverName})`;
      else if (lang === 'de') message = `Fahrt ${tripRef} ist jetzt: ${statusPart} (${driverName})`;
      else if (lang === 'fr') message = `Le trajet ${tripRef} est maintenant : ${statusPart} (${driverName})`;
      else if (lang === 'es') message = `El viaje ${tripRef} ahora es: ${statusPart} (${driverName})`;
      else if (lang === 'pl') message = `Trasa ${tripRef} ma teraz status: ${statusPart} (${driverName})`;
      else message = `Trip ${tripRef} is now: ${statusPart} (${driverName})`;
    }
  } else if (message?.includes('a depășit timpul limită programat pentru livrare')) {
    const match = message.match(/Cursa (.*?) a depășit timpul limită/);
    const tripRef = match ? match[1] : '';
    if (lang === 'ro') message = `Cursa ${tripRef} a depășit timpul limită programat pentru livrare.`;
    else if (lang === 'en') message = `Trip ${tripRef} has exceeded the scheduled delivery deadline.`;
    else if (lang === 'nl') message = `Rit ${tripRef} heeft de geplande levertijd overschreden.`;
    else if (lang === 'de') message = `Fahrt ${tripRef} hat die geplante Lieferzeit überschritten.`;
    else if (lang === 'fr') message = `Le trajet ${tripRef} a dépassé l'heure de livraison prévue.`;
    else if (lang === 'es') message = `El viaje ${tripRef} ha superado el plazo de entrega previsto.`;
    else if (lang === 'pl') message = `Trasa ${tripRef} przekroczyła planowany termin dostawy.`;
    else message = `Trip ${tripRef} has exceeded the scheduled delivery deadline.`;
  } else if (message?.includes('are risc major de întârziere')) {
    const match = message.match(/Cursa (.*?) are risc major de întârziere/);
    const tripRef = match ? match[1] : '';
    if (lang === 'ro') message = `Cursa ${tripRef} are risc major de întârziere (>60 min).`;
    else if (lang === 'en') message = `Trip ${tripRef} has a major delay risk (>60 min).`;
    else if (lang === 'nl') message = `Rit ${tripRef} heeft een groot risico op vertraging (>60 min).`;
    else if (lang === 'de') message = `Fahrt ${tripRef} hat ein hohes Verspätungsrisiko (>60 min).`;
    else if (lang === 'fr') message = `Le trajet ${tripRef} présente un risque de retard majeur (>60 min).`;
    else if (lang === 'es') message = `El viaje ${tripRef} tiene un riesgo importante de retraso (>60 min).`;
    else if (lang === 'pl') message = `Trasa ${tripRef} ma wysokie ryzyko opóźnienia (>60 min).`;
    else message = `Trip ${tripRef} has a major delay risk (>60 min).`;
  } else if (message?.includes('a fost creată pe') && message?.includes('și trebuie aprobată')) {
    const match = message.match(/Factura provizorie (.*?) pentru clientul (.*?) a fost creată pe/);
    if (match) {
      const invNum = match[1];
      const clientName = match[2];
      if (lang === 'ro') message = `Factura provizorie ${invNum} (${clientName}) este mai veche de 7 zile și necesită aprobare.`;
      else if (lang === 'en') message = `Draft invoice ${invNum} (${clientName}) is older than 7 days and requires approval.`;
      else if (lang === 'nl') message = `Conceptfactuur ${invNum} (${clientName}) is ouder dan 7 dagen en vereist goedkeuring.`;
      else if (lang === 'de') message = `Entwurfsrechnung ${invNum} (${clientName}) ist älter als 7 Tage und erfordert eine Genehmigung.`;
      else if (lang === 'fr') message = `La facture brouillon ${invNum} (${clientName}) date de plus de 7 jours et nécessite une approbation.`;
      else if (lang === 'es') message = `La factura borrador ${invNum} (${clientName}) tiene más de 7 días y requiere aprobación.`;
      else if (lang === 'pl') message = `Faktura robocza ${invNum} (${clientName}) ma ponad 7 dni i wymaga zatwierdzenia.`;
      else message = `Draft invoice ${invNum} (${clientName}) is older than 7 days and requires approval.`;
    }
  } else if (message?.includes('Factura provizorie') && message?.includes('așteaptă aprobarea')) {
    const match = message.match(/Factura provizorie (.*?) pentru clientul (.*?) așteaptă aprobarea/);
    if (match) {
      const invNum = match[1];
      const clientName = match[2];
      if (lang === 'ro') message = `Factura provizorie ${invNum} (${clientName}) așteaptă aprobarea ta.`;
      else if (lang === 'en') message = `Draft invoice ${invNum} (${clientName}) is waiting for your approval.`;
      else if (lang === 'nl') message = `Conceptfactuur ${invNum} (${clientName}) wacht op uw goedkeuring.`;
      else if (lang === 'de') message = `Entwurfsrechnung ${invNum} (${clientName}) wartet auf Ihre Genehmigung.`;
      else if (lang === 'fr') message = `La facture brouillon ${invNum} (${clientName}) attend votre approbation.`;
      else if (lang === 'es') message = `La factura borrador ${invNum} (${clientName}) espera tu aprobación.`;
      else if (lang === 'pl') message = `Faktura robocza ${invNum} (${clientName}) czeka na Twoje zatwierdzenie.`;
      else message = `Draft invoice ${invNum} (${clientName}) is waiting for your approval.`;
    }
  } else if (message === 'notif_chat_file') {
    message = t('notif_chat_file') || message;
  }

  // Country names inside stored texts (routes, addresses, document names) must
  // follow the interface language too, not the language of the event that
  // produced the notification.
  return { title: translateCountryNames(title, lang), message: translateCountryNames(message, lang) };
};


export default function Layout() {
  const { i18n, t } = useTranslation();
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const lang = (i18n.language || 'ro').slice(0, 2);
  // The socket/polling effect below is mounted once and keeps the first render's
  // `i18n`/`t` in its closure; a ref always points at the instance of the latest
  // render, so a toast raised later follows the language the user picked.
  const i18nRef = useRef(i18n);
  i18nRef.current = i18n;

  // The TMS session ends 12 hours after sign-in and the server refuses to renew
  // it. Sign the browser out at the same moment, so an idle tab is closed
  // instead of staying on a screen whose next request would fail.
  useEffect(() => {
    let timer: number | undefined;
    const expire = () => {
      logout();
      navigate('/login', { replace: true });
    };
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      const raw = localStorage.getItem(SESSION_EXPIRES_KEY);
      const expiresAt = raw ? Date.parse(raw) : NaN;
      if (!Number.isFinite(expiresAt)) return;
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        expire();
        return;
      }
      timer = window.setTimeout(expire, Math.min(remaining, 2_147_483_647));
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState === 'visible') schedule();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [logout, navigate]);
  const getPageTitle = (pathname: string, language: string) => {
    const norm = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
    const direct = PAGE_TITLES[norm];
    if (direct) {
      return direct[language] || direct['en'] || 'HapCargo';
    }
    const segments = norm.split('/').filter(Boolean);
    if (segments.length > 0) {
      const parent = PAGE_TITLES['/' + segments[0]];
      if (parent) {
        return parent[language] || parent['en'] || 'HapCargo';
      }
    }
    return 'HapCargo';
  };
  const title = getPageTitle(location.pathname, lang);
  // Dense workspace pages (Planning board) manage their own date controls and spacing.
  const isDenseWorkspace = location.pathname === '/planning';

  // Module tab groups (Orders/Quotes, Trucks/Trailers, Payroll/Settlements) rendered in the topbar.
  const [searchParams, setSearchParams] = useSearchParams();
  const isOrdersPath = location.pathname.startsWith('/orders');
  const isFleetPath = location.pathname === '/fleet';
  const isPayrollPath = location.pathname === '/payroll';
  // Unread quote requests, shown on the Quote Requests tab in this topbar.
  const unreadQuotes = useNewQuotesCount();
  useEffect(() => {
    if (!canSection(user, 'websiteQuotes', 'orders')) return;
    let alive = true;
    const load = async () => {
      try {
        const { data } = await api.get('/quotes');
        const list = Array.isArray(data) ? data : [];
        if (alive) newQuotesStore.set(list.filter((quote: any) => quote?.status === 'new').length);
      } catch {
        // A tab badge is not worth an error toast.
      }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [user?.id, user?.allowedPages]);

  // Tab labels always start with a capital letter, whatever the language says.
  const cap = (text: string) => (text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text);
  const moduleTabs = (() => {
    if (isOrdersPath && canSection(user, 'websiteQuotes', 'orders')) {
      return [
        { id: 'orders', label: cap(t('orders', 'Orders')), icon: Box },
        { id: 'quotes', label: cap(t('websiteQuotes', 'Quote Requests')), icon: Globe },
      ];
    }
    if (isFleetPath) {
      return [
        ...(canSection(user, 'trucks', 'fleet') ? [{ id: 'trucks', label: cap(t('trucks', 'Trucks')), icon: Truck }] : []),
        ...(canSection(user, 'trailers', 'fleet') ? [{ id: 'trailers', label: cap(t('trailers', 'Trailers')), icon: Container }] : []),
        ...((canSection(user, 'co2', 'fleet') || canSection(user, 'trucks', 'fleet') || canSection(user, 'trailers', 'fleet'))
          ? [{ id: 'co2', label: cap(t('emissions_tab', 'CO₂ & Environment')), icon: Leaf }]
          : []),
      ];
    }
    if (isPayrollPath) {
      return [
        ...(canSection(user, 'payroll', 'payroll') ? [{ id: 'payroll', label: cap(t('payroll', 'Payroll')), icon: Banknote }] : []),
        ...(canSection(user, 'settlements', 'payroll') ? [{ id: 'settlements', label: cap(t('settlements', 'Settlements')), icon: Wallet }] : []),
      ];
    }
    return [];
  })();
  const requestedTab = searchParams.get('tab');
  const activeModuleTab = isOrdersPath
    ? (requestedTab === 'quotes' ? 'quotes' : 'orders')
    : moduleTabs.some(x => x.id === requestedTab) ? requestedTab! : moduleTabs[0]?.id || '';
  const selectModuleTab = (id: string) => {
    const next = new URLSearchParams(searchParams);
    if (id === 'orders') next.delete('tab'); else next.set('tab', id);
    setSearchParams(next, { replace: false });
  };

  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // The desktop (Windows) toast is the TMS's only notification popup: the in-app
  // card was removed so the same notification is never shown twice. It stays on
  // unless the user turns it off from the bell menu.
  const [osNotificationsEnabled, setOsNotificationsEnabled] = useState(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    if (localStorage.getItem('osNotifications') === 'false') return false;
    return Notification.permission !== 'denied';
  });

  // Browsers only show the permission prompt after a gesture, so ask on the
  // first click when notifications are on but the permission was never decided.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (localStorage.getItem('osNotifications') === 'false') return;
    if (Notification.permission !== 'default') return;

    let asked = false;
    const detach = () => {
      document.removeEventListener('pointerdown', ask);
      document.removeEventListener('keydown', ask);
    };
    const ask = async () => {
      if (asked) return;
      asked = true;
      detach();
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setOsNotificationsEnabled(false);
        localStorage.setItem('osNotifications', 'false');
      }
    };
    document.addEventListener('pointerdown', ask);
    document.addEventListener('keydown', ask);
    return detach;
  }, []);

  const toggleOsNotifications = async () => {
    if (!osNotificationsEnabled) {
      if (!("Notification" in window)) {
        toast.error(t('notif_os_unsupported', 'This browser does not support desktop notifications.'));
        return;
      }
      let permission = Notification.permission;
      if (permission !== "granted") {
        permission = await Notification.requestPermission();
      }
      if (permission === "granted") {
        setOsNotificationsEnabled(true);
        localStorage.setItem('osNotifications', 'true');
        toast.success(t('notif_os_enabled', 'Desktop notifications enabled!'));
      } else {
        toast.error(t('notif_os_denied', 'Permission for desktop notifications was denied.'));
      }
    } else {
      setOsNotificationsEnabled(false);
      localStorage.setItem('osNotifications', 'false');
      toast.success(t('notif_os_disabled', 'Desktop notifications disabled.'));
    }
  };

  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('theme') === 'dark' ||
        (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    return false;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  useEffect(() => {
    document.title = title ? `${title} — HapCargo` : 'HapCargo';
  }, [title]);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(deferredPrompt);
  const [isStandalone, setIsStandalone] = useState(
    typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches
  );
  
  const lastNotifIdRef = useRef<string | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const filteredNavItems = filterNavItems(user, navItems);
  const fallbackPath = filteredNavItems[0]?.to || '/dashboard';

  // A page hidden in the sidebar must also be unreachable by typing its URL.
  useEffect(() => {
    if (!user) return;
    const segment = location.pathname.split('/').filter(Boolean)[0] || 'dashboard';
    const legacyPage: Record<string, string> = {
      trucks: 'fleet', trailers: 'fleet', co2: 'fleet', settlements: 'payroll', ifta: 'euTransit',
      tracking: 'liveMap', track: 'liveMap', 'website-quotes': 'orders',
    };
    const page = legacyPage[segment] || segment;
    if (!navItems.some(item => item.key === page)) return;
    if (!canModule(user, page) && location.pathname !== fallbackPath) {
      navigate(fallbackPath, { replace: true });
    }
  }, [location.pathname, user, fallbackPath, navigate]);

  const navigateSidebar = (direction: number) => {
    if (filteredNavItems.length === 0) return;
    const currentIndex = filteredNavItems.findIndex(item => item.to === location.pathname);
    let nextIndex = currentIndex + direction;
    if (nextIndex < 0) nextIndex = filteredNavItems.length - 1;
    if (nextIndex >= filteredNavItems.length) nextIndex = 0;
    navigate(filteredNavItems[nextIndex].to);
  };

  /** Jump straight into the current page's search box instead of clicking it. */
  const focusPageSearch = () => {
    const explicit = document.querySelector('[data-page-search]') as HTMLInputElement | null;
    const fallback = Array.from(
      document.querySelectorAll('input[type="search"], input[type="text"]'),
    ).find((input) => /search|caut|zoek|such|busc|szuk/i.test((input as HTMLInputElement).placeholder || '')) as
      | HTMLInputElement
      | undefined;
    const target = explicit || fallback;
    if (target) {
      target.focus();
      target.select();
    }
  };

  // Each screen starts in editing mode; the "arrows walk the form" state is
  // per form session, not something that follows the user across pages.
  useEffect(() => {
    stopFieldNavigation();
  }, [location.pathname]);

  // Moving to another screen from the sidebar leaves the focus on that link, so
  // the keyboard (and Tab order) starts in the menu instead of the page that was
  // just opened. Hand the keyboard to the content as soon as the route changes.
  useEffect(() => {
    const main = document.querySelector<HTMLElement>('main[data-app-scroll]');
    if (!main) return;
    main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  }, [location.pathname]);

  // A desktop/PWA window can boot without keyboard focus: shortcuts and the
  // keyboard cursor only work once the window itself is focused, which made
  // people click the page first. Nudge it on mount and whenever it reappears.
  useEffect(() => {
    const wake = () => {
      try {
        window.focus();
      } catch {
        /* the browser refused; the first click still focuses the page */
      }
    };
    wake();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, []);

  useShortcuts({
    'shift+h': () => setIsShortcutsModalOpen(true),
    // "?" is what people press to see what the keys are. The actual e.key is
    // "?" (Shift+/ on a US layout) or "/" with shift on other layouts.
    'shift+?': () => setIsShortcutsModalOpen(true),
    'shift+/': () => setIsShortcutsModalOpen(true),
    'f12': () => setIsLogoutModalOpen(true),
    'shift+arrowup': () => navigateSidebar(-1),
    'shift+arrowdown': () => navigateSidebar(1),
    // Cmd/Ctrl+K is the palette shortcut every other tool uses. A page with its
    // own palette (planning) claims it first, so only one palette ever opens.
    'shift+k': () => { if (!runPageQuickCommand()) setIsSearchOpen(true); },
    'ctrl+k': () => { if (!runPageQuickCommand()) setIsSearchOpen(true); },
    'meta+k': () => { if (!runPageQuickCommand()) setIsSearchOpen(true); },
    '/': () => focusPageSearch(),
    'shift+n': () => {}, // Prevent default browser behavior if page has no handler
    'escape': () => {
      const hasOpenModal = document.querySelector('.fixed.inset-0, [role="dialog"]');
      if (!hasOpenModal) {
        window.history.back();
      }
    }
  });
  const playNotificationSound = () => {
    try {
      const ctx = getAudioContext();
      if (!ctx || ctx.state !== 'running') return;
      
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      gain1.gain.setValueAtTime(0.25, ctx.currentTime);
      gain1.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.4);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(659.25, ctx.currentTime + 0.12); // E5
      gain2.gain.setValueAtTime(0.25, ctx.currentTime + 0.12);
      gain2.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(ctx.currentTime + 0.12);
      osc2.stop(ctx.currentTime + 0.6);
    } catch (e) {}
  };

  useEffect(() => {
    fetchNotifications();
    
    // Connect socket for real-time notifications
    const socket = getRealtimeSocket();
    
    socket.on('newNotification', () => {
      // Small delay to ensure DB sync before fetching
      setTimeout(fetchNotifications, 500);
    });

    // One operational event feeds every TMS view. Pages listen for this DOM
    // event and reload the row while preserving their filters and pagination.
    const onOperational = (payload: any) => {
      window.dispatchEvent(new CustomEvent('hapcargo:operational-update', { detail: payload }));
      // A colleague changed a stop: an open form on that stop is stale too.
      if (payload?.stopId) {
        window.dispatchEvent(new CustomEvent('hapcargo:entity-updated', {
          detail: { entityType: 'TripStop', entityId: payload.stopId, at: payload.at },
        }));
      }
    };
    socket.on('tripStatusUpdate', onOperational);
    socket.on('deliveryIncident', onOperational);

    // A record was saved somewhere in the TMS. Open lists reload it and an open
    // form shows that its copy is stale instead of saving over the change.
    const onEntityUpdated = (payload: any) => {
      window.dispatchEvent(new CustomEvent('hapcargo:entity-updated', { detail: payload }));
      if (payload?.entityType === 'Order') {
        window.dispatchEvent(new CustomEvent('hapcargo:operational-update', { detail: payload }));
      }
    };
    socket.on('entityUpdated', onEntityUpdated);

    const interval = setInterval(fetchNotifications, 60000); // keep a fallback sync every minute

    return () => {
      clearInterval(interval);
      socket.off('tripStatusUpdate', onOperational);
      socket.off('deliveryIncident', onOperational);
      socket.off('entityUpdated', onEntityUpdated);
    };
  }, []);

  useEffect(() => {
    const listener = (e: any) => setInstallPrompt(e);
    installPromptListeners.push(listener);
    
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleMediaChange = (e: MediaQueryListEvent) => setIsStandalone(e.matches);
    mediaQuery.addEventListener('change', handleMediaChange);

    return () => {
      installPromptListeners = installPromptListeners.filter(l => l !== listener);
      mediaQuery.removeEventListener('change', handleMediaChange);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent | PointerEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('pointerdown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, []);

  const fetchNotifications = async () => {
    try {
      const res = await api.get('/notifications');
      if (res.data) {
        // Only show unread notifications in the dropdown panel
        const unreadList = (res.data.data || []).filter((n: any) => !n.isRead);
        setNotifications(unreadList);
        setUnreadCount(res.data.unreadCount);

        if (res.data.data && res.data.data.length > 0) {
          const latest = res.data.data[0];
          if (lastNotifIdRef.current !== null && latest.id !== lastNotifIdRef.current && !latest.isRead) {
            lastNotifIdRef.current = latest.id;

            // Read the stored preference instead of the state: this function is
            // captured by the socket/interval effect and would keep a stale value.
            const osEnabled = localStorage.getItem('osNotifications') !== 'false';
            const canNotify =
              osEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted';
            if (canNotify) {
              // This poller is mounted once (socket/interval effect), so it keeps
              // the first render's `lang`/`t` in its closure. Read the language at
              // call time, otherwise a toast after switching to Dutch would still
              // be translated to Romanian.
              const liveI18n = i18nRef.current || i18n;
              const toastLang = (
                liveI18n.language ||
                localStorage.getItem('hapcargo_lang') ||
                'ro'
              ).slice(0, 2);
              // One surface only: the Windows/desktop toast, never an extra card.
              const { title: notifTitle, message } = formatNotification(
                latest,
                toastLang,
                liveI18n.t.bind(liveI18n),
              );
              // The tag lets Windows replace the same notification when a second
              // TMS tab polls it too, instead of stacking two toasts.
              new Notification(notifTitle, {
                body: message,
                tag: `tms-${latest.id}`,
                icon: '/pwa-192x192.png',
              });
            } else {
              // Without the desktop toast the chime is the only signal; it must
              // not double the sound the system notification already plays.
              playNotificationSound();
            }
          } else if (lastNotifIdRef.current === null) {
            lastNotifIdRef.current = latest.id;
          }
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      if (id === 'all') {
        setNotifications([]);
        setUnreadCount(0);
      } else {
        setNotifications(prev => prev.filter(n => n.id !== id));
        setUnreadCount(prev => Math.max(0, prev - 1));
      }
      await api.patch(`/notifications/${id}/read`);
      fetchNotifications();
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (e) {
      console.error('Logout error', e);
    }
    logout();
    navigate('/login');
  };

  const handleLogoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
    } catch (e) {
      console.error('Logout all error', e);
    }
    logout();
    navigate('/login');
  };

  const handleInstallPWA = () => {
    if (installPrompt) {
      installPrompt.prompt();
      installPrompt.userChoice.then((choiceResult: any) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        }
        setInstallPrompt(null);
        deferredPrompt = null;
      });
    } else {
      toast(t('pwa_install_unavailable', 'Aplicația este deja instalată sau instalarea automată nu este disponibilă în acest browser.'), {
        icon: 'ℹ️',
        duration: 4000
      });
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-surface relative">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      <KeyboardCursor />
      <div className="flex-1 flex flex-col overflow-hidden w-full">
        {/* Top Bar */}
        <header className="h-16 bg-card border-b border-border flex items-center justify-between px-4 md:px-6 flex-shrink-0 shadow-sm">
          <div className="flex items-center gap-3">
            <button 
              className="md:hidden p-2 -ml-2 text-text-secondary hover:bg-surface rounded-lg"
              onClick={() => setIsSidebarOpen(true)}
            >
              <Menu className="w-6 h-6" />
            </button>
            <div>
              <h2 className="text-base font-semibold text-text">{title}</h2>
              {!isDenseWorkspace && (
                <p className="text-xs text-text-secondary hidden sm:block">
                  {formatDate(new Date().toISOString())}
                </p>
              )}
            </div>
            {/* Module tabs — right next to the page title */}
            {moduleTabs.length > 0 && (
              <div className="hidden md:flex items-center gap-1 bg-surface/70 border border-border rounded-full p-1 ml-2 shadow-sm">
                {moduleTabs.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => selectModuleTab(tab.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors flex items-center gap-1.5 ${activeModuleTab === tab.id ? 'bg-primary text-white' : 'text-text-secondary hover:text-text hover:bg-surface/60'}`}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    {tab.label}
                    {tab.id === 'quotes' && unreadQuotes > 0 && (
                      <span
                        className={`ml-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-black tabular-nums ${activeModuleTab === tab.id ? 'bg-white text-primary' : 'bg-primary text-white'}`}
                      >
                        {unreadQuotes}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* Global Search Icon */}
            <button 
              onClick={() => setIsSearchOpen(true)}
              title={t('sc_search', 'Caută/deschide orice (Ctrl+K)')}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-border hover:bg-surface hover:border-primary/40 transition-all text-text-secondary"
            >
              <Search className="w-4 h-4" />
            </button>
            {/* Help & guide */}
            <button
              onClick={() => navigate('/help')}
              title={t('guide_title', 'Help & guide')}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-border hover:bg-surface hover:border-primary/40 transition-all text-text-secondary"
            >
              <BookOpen className="w-4 h-4" />
            </button>
            {/* Personal agenda */}
            <AgendaButton />
            {/* Shortcuts Help Icon */}
            <button 
              onClick={() => setIsShortcutsModalOpen(true)}
              title={t('shortcuts_title', 'Scurtături tastatură (?)')}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-border hover:bg-surface hover:border-primary/40 transition-all text-text-secondary"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            {/* Dark Mode Toggle */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              title={isDarkMode ? t('light_mode', 'Light Mode') : t('dark_mode', 'Dark Mode')}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-border hover:bg-surface hover:border-primary/40 transition-all text-text-secondary"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notification bell */}
            <div className="relative" ref={notifRef}>
              <button 
                onClick={() => setIsNotifOpen(!isNotifOpen)}
                className="relative w-9 h-9 flex items-center justify-center rounded-xl border border-border hover:bg-surface hover:border-primary/40 transition-all"
              >
                <Bell className="w-4 h-4 text-text-secondary" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary rounded-full" />
                )}
              </button>
              
              {isNotifOpen && (
                <div className="absolute top-12 right-0 w-80 bg-card rounded-xl shadow-xl border border-border overflow-hidden z-50 flex flex-col max-h-[420px]">
                  <div className="p-3 border-b border-border flex justify-between items-center bg-surface">
                    <span className="font-semibold text-text text-sm">{t('notif_title')}</span>
                    <div className="flex items-center gap-3">
                      <button 
                        onClick={toggleOsNotifications} 
                        title={osNotificationsEnabled ? t('notif_os_disable', 'Disable Desktop Notifications') : t('notif_os_enable', 'Enable Desktop Notifications')} 
                        className={`p-1.5 rounded-md transition-colors ${osNotificationsEnabled ? 'text-primary bg-primary/10' : 'text-text-secondary hover:bg-surface'}`}
                      >
                         <BellRing className="w-4 h-4" />
                      </button>
                      {unreadCount > 0 && (
                        <button onClick={() => markAsRead('all')} className="text-xs text-primary hover:underline flex items-center gap-1">
                          <CheckCheck className="w-3 h-3" /> {t('notif_mark_all_read')}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-y-auto flex-1 p-2">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-sm text-text-secondary flex flex-col items-center gap-2">
                        <Bell className="w-8 h-8 text-border" />
                        {t('notif_no_notifications')}
                      </div>
                    ) : (
                      notifications.map(n => {
                        const { title: translatedTitle, message: translatedMessage } = formatNotification(n, lang, t);

                        // Icon by type
                        const NotifIcon = n.type === 'document' ? FileText
                          : n.type === 'chat' ? MessageSquare
                          : n.type === 'trip' ? Truck
                          : AlertTriangle;

                        const iconColor = n.type === 'document' ? 'text-blue-500'
                          : n.type === 'chat' ? 'text-green-500'
                          : n.type === 'trip' ? 'text-orange-500'
                          : 'text-red-500';

                        const localeMap: Record<string,string> = { ro:'ro-RO', en:'en-GB', nl:'nl-NL', de:'de-DE', fr:'fr-FR', es:'es-ES', pl:'pl-PL' };

                        return (
                          <div
                            key={n.id}
                            onClick={() => { 
                              if (!n.isRead) markAsRead(n.id); 
                              if (n.type === 'document') navigate('/documents');
                              else if (n.type === 'chat') navigate('/chat');
                              else if (n.type === 'trip') navigate('/trips');
                              setIsNotifOpen(false);
                            }}
                            className={`flex gap-3 p-3 rounded-lg mb-1 cursor-pointer transition-colors ${
                              n.isRead ? 'opacity-60 hover:bg-surface' : 'bg-primary/5 border border-primary/15 hover:bg-primary/10'
                            }`}
                          >
                            <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center bg-surface border border-border`}>
                              <NotifIcon className={`w-4 h-4 ${iconColor}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex justify-between items-start">
                                <span className="font-semibold text-text text-xs leading-tight">{translatedTitle}</span>
                                {!n.isRead && <div className="w-2 h-2 rounded-full bg-primary mt-0.5 flex-shrink-0 ml-1" />}
                              </div>
                              <p className="text-xs text-text-secondary line-clamp-2 mt-0.5 leading-snug">{translatedMessage}</p>
                              <span className="text-[10px] text-text-secondary/50 mt-1 block">
                                {new Date(n.createdAt).toLocaleString(localeMap[lang] || 'en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                              </span>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                markAsRead(n.id);
                              }}
                              title={lang === 'ro' ? 'Marchează ca citit și șterge din panou' : 'Mark as read & dismiss'}
                              className="p-1 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-lg transition-colors ml-1 flex-shrink-0 self-start"
                            >
                              <CheckCheck className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Language Dropdown */}
            <LanguageDropdown />

            {/* User Profile Dropdown */}
            <div className="relative pl-3 border-l border-border" ref={profileRef}>
              <button 
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-2.5 p-1 rounded-xl hover:bg-surface transition-colors focus:outline-none"
              >
                <div className="w-8 h-8 rounded-full bg-primary-light flex items-center justify-center flex-shrink-0">
                  <span className="text-primary font-bold text-sm">{user?.name?.[0]?.toUpperCase()}</span>
                </div>
                <div className="hidden md:block text-left mr-1">
                  <div className="text-sm font-semibold text-text leading-tight">{user?.name}</div>
                  <div className="text-xs text-text-secondary capitalize">{user?.role}</div>
                </div>
              </button>

              {isProfileOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-card border border-border shadow-xl rounded-xl overflow-hidden z-50 animate-fade-in origin-top-right">
                  <div className="p-1">
                    {/* PWA Install Button */}
                    {!isStandalone && (
                      <button 
                        onClick={handleInstallPWA}
                        className="w-full text-left px-3 py-2 text-sm text-primary hover:bg-primary/5 rounded-lg transition-colors flex items-center gap-2 font-medium"
                      >
                        <Download className="w-4 h-4" />
                        {t('install_app', 'Install HAPCARGO')}
                      </button>
                    )}
                    
                    <button 
                      onClick={() => { setIsLogoutModalOpen(true); setIsProfileOpen(false); }}
                      className="w-full text-left px-3 py-2 text-sm text-error hover:bg-error/5 rounded-lg transition-colors flex items-center gap-2 mt-1"
                    >
                      <LogOut className="w-4 h-4" />
                      {t('logout', 'Logout')}
                    </button>

                    <button 
                      onClick={() => { handleLogoutAll(); setIsProfileOpen(false); }}
                      className="w-full text-left px-3 py-2 text-sm text-error hover:bg-error/5 rounded-lg transition-colors flex items-center gap-2 mt-1"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      {t('logout_all', 'Logout from all devices')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main content */}
        <main data-app-scroll className="flex-1 overflow-y-auto bg-surface focus:outline-none">
          <div className={`${isDenseWorkspace ? 'p-0' : 'p-4 md:p-6'} w-full mx-auto`}>
            <Outlet />
          </div>
        </main>
      </div>

      <ShortcutsHelpModal 
        isOpen={isShortcutsModalOpen} 
        onClose={() => setIsShortcutsModalOpen(false)} 
      />

      <GlobalSearchModal 
        isOpen={isSearchOpen} 
        onClose={() => setIsSearchOpen(false)} 
      />

      {/* Password renewal: opens by itself inside the last 7 days, and on the
          first sign-in after an administrator reset. */}
      <PasswordRenewalSheet />

      <ConfirmModal
        isOpen={isLogoutModalOpen}
        title={t('logout', 'Logout')}
        message={t('confirm_logout', 'Sunteți sigur că doriți să vă deconectați?')}
        confirmText={t('logout', 'Logout')}
        cancelText={t('cancel', 'Cancel')}
        type="warning"
        onConfirm={handleLogout}
        onCancel={() => setIsLogoutModalOpen(false)}
      />
    </div>
  );
}
