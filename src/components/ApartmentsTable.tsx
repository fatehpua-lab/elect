import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Apartment } from '../types';
import { BlocRange, detectBlocFromNumero } from '../lib/residence';

type BlocFilter = 'TOUS' | 'A' | 'B' | 'C';
type ListeFilter = 'TOUS' | 'vert' | 'rouge';
type OccupationFilter = 'TOUS' | 'occupe' | 'non_occupe';
type SoldeFilter = 'TOUS' | 'positif' | 'nul' | 'negatif';
type SortKey =
  | 'lotOrder'
  | 'numero'
  | 'bloc'
  | 'etage'
  | 'occupantNom'
  | 'telephone'
  | 'sousCompteurSerie'
  | 'statutOccupation'
  | 'couleurListe'
  | 'soldeElectricite';
type SortDir = 'asc' | 'desc';

interface ApartmentsTableProps {
  apartments: Apartment[];
  blocRanges: BlocRange[];
  canViewAnyDetails: boolean;
  loading: boolean;
  onSelectApartment: (apt: Apartment) => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseScaledCents(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const neg = trimmed.startsWith('-');
  const unsigned = neg ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  if (!/^\d+$/.test(intPart) || (fracPart && !/^\d+$/.test(fracPart))) {
    return null;
  }
  const cents = Number(intPart) * 100 + Number((fracPart + '00').slice(0, 2));
  return neg ? -cents : cents;
}

function matchesNumeroFilter(numero: string, queryRaw: string): boolean {
  const q = queryRaw.trim();
  if (!q) return true;

  // Plage intelligente : ex "29-38", "29..38", "29 à 38"
  const rangeMatch = q.match(/^(\d+)\s*(?:-|\.\.|à|a)\s*(\d+)$/i);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    const num = Number(numero.trim());
    if (Number.isInteger(num)) {
      const low = Math.min(start, end);
      const high = Math.max(start, end);
      return num >= low && num <= high;
    }
  }

  // Liste séparée par virgules ou espaces : ex "29, 35, 42"
  if (/[,\s]+/.test(q)) {
    const tokens = q
      .split(/[,\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length > 1) {
      const lowNum = numero.trim().toLowerCase();
      return tokens.some((tok) => lowNum === tok || lowNum.startsWith(tok));
    }
  }

  return numero.toLowerCase().includes(q.toLowerCase());
}

function compareNatural(a: string, b: string): number {
  const na = Number(a.trim());
  const nb = Number(b.trim());
  if (Number.isFinite(na) && Number.isFinite(nb) && a.trim() !== '' && b.trim() !== '') {
    return na - nb;
  }
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

export function ApartmentsTable({
  apartments,
  blocRanges,
  canViewAnyDetails,
  loading,
  onSelectApartment,
}: ApartmentsTableProps) {
  const [globalSearch, setGlobalSearch] = useState('');
  const [blocFilter, setBlocFilter] = useState<BlocFilter>('TOUS');
  const [etageFilter, setEtageFilter] = useState<string>('TOUS');
  const [occupationFilter, setOccupationFilter] =
    useState<OccupationFilter>('TOUS');
  const [listeFilter, setListeFilter] = useState<ListeFilter>('TOUS');
  const [soldeFilter, setSoldeFilter] = useState<SoldeFilter>('TOUS');

  // Filtres intelligents par colonne
  const [colNumero, setColNumero] = useState('');
  const [colNom, setColNom] = useState('');
  const [colTel, setColTel] = useState('');
  const [colMarqueur, setColMarqueur] = useState('');

  // Tri
  const [sortKey, setSortKey] = useState<SortKey>('lotOrder');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const blocCounts = useMemo(
    () => ({
      A: apartments.filter((a) => a.bloc === 'A').length,
      B: apartments.filter((a) => a.bloc === 'B').length,
      C: apartments.filter((a) => a.bloc === 'C').length,
    }),
    [apartments]
  );

  const detectedSearchBloc = useMemo(
    () => detectBlocFromNumero(globalSearch, blocRanges),
    [globalSearch, blocRanges]
  );

  const hasActiveFilters = Boolean(
    globalSearch.trim() ||
      blocFilter !== 'TOUS' ||
      etageFilter !== 'TOUS' ||
      occupationFilter !== 'TOUS' ||
      listeFilter !== 'TOUS' ||
      soldeFilter !== 'TOUS' ||
      colNumero.trim() ||
      colNom.trim() ||
      colTel.trim() ||
      colMarqueur.trim() ||
      sortKey !== 'lotOrder' ||
      sortDir !== 'asc'
  );

  const resetAllFilters = () => {
    setGlobalSearch('');
    setBlocFilter('TOUS');
    setEtageFilter('TOUS');
    setOccupationFilter('TOUS');
    setListeFilter('TOUS');
    setSoldeFilter('TOUS');
    setColNumero('');
    setColNom('');
    setColTel('');
    setColMarqueur('');
    setSortKey('lotOrder');
    setSortDir('asc');
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const gNorm = normalizeText(globalSearch);
    const gCompact = globalSearch.replace(/[\s.-]/g, '').toLowerCase();
    const nomNorm = normalizeText(colNom);
    const telCompact = colTel.replace(/[\s.-]/g, '').toLowerCase();
    const marqueurNorm = normalizeText(colMarqueur);

    const filtered = apartments.filter((apt) => {
      if (blocFilter !== 'TOUS' && apt.bloc !== blocFilter) return false;
      if (etageFilter !== 'TOUS' && apt.etage !== etageFilter) return false;
      if (
        occupationFilter !== 'TOUS' &&
        apt.statutOccupation !== occupationFilter
      ) {
        return false;
      }
      if (listeFilter !== 'TOUS' && apt.couleurListe !== listeFilter) {
        return false;
      }

      if (soldeFilter !== 'TOUS') {
        const cents = parseScaledCents(apt.soldeElectricite);
        if (cents === null) return false;
        if (soldeFilter === 'positif' && cents <= 0) return false;
        if (soldeFilter === 'nul' && cents !== 0) return false;
        if (soldeFilter === 'negatif' && cents >= 0) return false;
      }

      if (!matchesNumeroFilter(apt.numero, colNumero)) return false;

      if (nomNorm && !normalizeText(apt.occupantNom).includes(nomNorm)) {
        return false;
      }

      if (telCompact) {
        const aptTel = apt.telephone.replace(/[\s.-]/g, '').toLowerCase();
        if (!aptTel.includes(telCompact)) return false;
      }

      if (
        marqueurNorm &&
        !normalizeText(apt.sousCompteurSerie).includes(marqueurNorm)
      ) {
        return false;
      }

      if (gNorm) {
        const aptTel = apt.telephone.replace(/[\s.-]/g, '').toLowerCase();
        const matchGlobal =
          matchesNumeroFilter(apt.numero, globalSearch) ||
          normalizeText(apt.occupantNom).includes(gNorm) ||
          normalizeText(apt.sousCompteurSerie).includes(gNorm) ||
          aptTel.includes(gCompact) ||
          `bloc ${apt.bloc.toLowerCase()}`.includes(gNorm) ||
          `etage ${apt.etage.toLowerCase()}`.includes(gNorm);
        if (!matchGlobal) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'lotOrder':
          cmp = a.lotOrder - b.lotOrder;
          break;
        case 'numero':
          cmp = compareNatural(a.numero, b.numero);
          break;
        case 'bloc':
          cmp = a.bloc.localeCompare(b.bloc) || compareNatural(a.numero, b.numero);
          break;
        case 'etage':
          cmp = compareNatural(a.etage || '99', b.etage || '99') || compareNatural(a.numero, b.numero);
          break;
        case 'occupantNom':
          cmp = (a.occupantNom || 'zzz').localeCompare(
            b.occupantNom || 'zzz',
            'fr',
            { sensitivity: 'base' }
          );
          break;
        case 'telephone':
          cmp = (a.telephone || 'zzz').localeCompare(b.telephone || 'zzz');
          break;
        case 'sousCompteurSerie':
          cmp = compareNatural(
            a.sousCompteurSerie || 'zzz',
            b.sousCompteurSerie || 'zzz'
          );
          break;
        case 'statutOccupation':
          cmp =
            a.statutOccupation.localeCompare(b.statutOccupation) ||
            compareNatural(a.numero, b.numero);
          break;
        case 'couleurListe':
          cmp = a.couleurListe.localeCompare(b.couleurListe);
          break;
        case 'soldeElectricite': {
          const ca = parseScaledCents(a.soldeElectricite);
          const cb = parseScaledCents(b.soldeElectricite);
          if (ca === null && cb === null) cmp = 0;
          else if (ca === null) cmp = 1;
          else if (cb === null) cmp = -1;
          else cmp = ca - cb;
          break;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    apartments,
    globalSearch,
    blocFilter,
    etageFilter,
    occupationFilter,
    listeFilter,
    soldeFilter,
    colNumero,
    colNom,
    colTel,
    colMarqueur,
    sortKey,
    sortDir,
  ]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-sky-200/60 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-sky-300 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-sky-300 shrink-0" />
    );
  };

  if (loading && apartments.length === 0) {
    return (
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 p-10 text-center text-sm text-slate-500">
        Chargement des appartements...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barre supérieure : recherche globale intelligente + filtres rapides */}
      <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Bloc filter */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              {(['TOUS', 'A', 'B', 'C'] as BlocFilter[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBlocFilter(b)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    blocFilter === b
                      ? 'bg-[#0F2942] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {b === 'TOUS'
                    ? `Tous (${apartments.length})`
                    : `Bloc ${b} (${blocCounts[b]})`}
                </button>
              ))}
            </div>

            {/* Segmented Liste filter */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { key: 'TOUS', label: 'Tous états' },
                  { key: 'vert', label: 'À jour' },
                  { key: 'rouge', label: 'En retard' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setListeFilter(item.key)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    listeFilter === item.key
                      ? 'bg-white text-[#0F2942] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Recherche rapide (N°, plage 29-38, nom, tél)..."
                className="w-full min-h-[40px] pl-10 pr-8 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
          </div>
        </div>

        {/* Ligne d'information discrète : détection de bloc + compteur résultats */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              <strong className="font-mono-tabular text-slate-800">
                {filteredAndSorted.length}
              </strong>{' '}
              lot{filteredAndSorted.length > 1 ? 's' : ''} affiché
              {filteredAndSorted.length > 1 ? 's' : ''} sur{' '}
              <span className="font-mono-tabular">{apartments.length}</span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline text-slate-500">
              Astuce : filtrez par colonne ou tapez une plage (ex.{' '}
              <span className="font-mono-tabular text-slate-700">29-38</span>)
            </span>
          </div>

          {detectedSearchBloc && (
            <span className="text-emerald-700 font-medium">
              Appt{' '}
              <span className="font-mono-tabular font-semibold">
                {globalSearch.trim()}
              </span>{' '}
              → Bloc {detectedSearchBloc} détecté automatiquement
            </span>
          )}
        </div>
      </div>

      {/* Contrôles mobiles de tri & filtres complémentaires */}
      <div className="md:hidden grid grid-cols-2 gap-2">
        <select
          value={etageFilter}
          onChange={(e) => setEtageFilter(e.target.value)}
          aria-label="Filtrer par étage"
          className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
        >
          <option value="TOUS">Tous étages (1–6)</option>
          {['1', '2', '3', '4', '5', '6'].map((fl) => (
            <option key={fl} value={fl}>
              Étage {fl}
            </option>
          ))}
        </select>

        <div className="flex gap-1.5">
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            aria-label="Trier par"
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
          >
            <option value="lotOrder">Tri : Ordre bloc</option>
            <option value="numero">Tri : N° Appt</option>
            <option value="etage">Tri : Étage</option>
            {canViewAnyDetails && (
              <option value="occupantNom">Tri : Propriétaire</option>
            )}
            <option value="soldeElectricite">Tri : Solde</option>
            <option value="couleurListe">Tri : État</option>
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            aria-label="Inverser l'ordre de tri"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 shadow-control cursor-pointer"
          >
            {sortDir === 'asc' ? (
              <ArrowUp className="w-4 h-4" />
            ) : (
              <ArrowDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Vue Desktop : Tableau thématique avec tri & recherche intelligente par colonne */}
      <div className="hidden md:block bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              {/* En-tête thématique bleu nuit avec tri par colonne */}
              <tr className="bg-gradient-to-r from-[#0F2942] via-[#133554] to-[#1A4369] text-white text-xs font-semibold">
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('numero')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'numero' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>N° Appt</span>
                    {renderSortIcon('numero')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('bloc')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'bloc' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>Bloc</span>
                    {renderSortIcon('bloc')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('etage')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'etage' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>Étage</span>
                    {renderSortIcon('etage')}
                  </button>
                </th>
                {canViewAnyDetails && (
                  <>
                    <th className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('occupantNom')}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                          sortKey === 'occupantNom'
                            ? 'bg-white/15 text-sky-200'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <span>Nom propriétaire</span>
                        {renderSortIcon('occupantNom')}
                      </button>
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('telephone')}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                          sortKey === 'telephone'
                            ? 'bg-white/15 text-sky-200'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <span>Téléphone</span>
                        {renderSortIcon('telephone')}
                      </button>
                    </th>
                  </>
                )}
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('sousCompteurSerie')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'sousCompteurSerie'
                        ? 'bg-white/15 text-sky-200'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>N° Marqueur</span>
                    {renderSortIcon('sousCompteurSerie')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('statutOccupation')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'statutOccupation'
                        ? 'bg-white/15 text-sky-200'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>Occupé / Vide</span>
                    {renderSortIcon('statutOccupation')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('couleurListe')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'couleurListe'
                        ? 'bg-white/15 text-sky-200'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>Liste</span>
                    {renderSortIcon('couleurListe')}
                  </button>
                </th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('soldeElectricite')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -mr-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'soldeElectricite'
                        ? 'bg-white/15 text-sky-200'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>Solde</span>
                    {renderSortIcon('soldeElectricite')}
                  </button>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap text-sky-200/90">
                  Action
                </th>
              </tr>

              {/* Ligne de recherche & filtres intelligents par colonne */}
              <tr className="bg-slate-50/95 border-b border-slate-200 text-xs">
                <th className="p-2 pl-3.5 font-normal">
                  <input
                    type="text"
                    value={colNumero}
                    onChange={(e) => setColNumero(e.target.value)}
                    placeholder="29 ou 29-38"
                    aria-label="Filtrer par numéro ou plage"
                    className="w-24 min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F2942]"
                  />
                </th>
                <th className="p-2 font-normal">
                  <select
                    value={blocFilter}
                    onChange={(e) => setBlocFilter(e.target.value as BlocFilter)}
                    aria-label="Filtrer par bloc"
                    className="w-full min-w-[74px] min-h-[32px] px-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0F2942]"
                  >
                    <option value="TOUS">Tous</option>
                    <option value="A">Bloc A</option>
                    <option value="B">Bloc B</option>
                    <option value="C">Bloc C</option>
                  </select>
                </th>
                <th className="p-2 font-normal">
                  <select
                    value={etageFilter}
                    onChange={(e) => setEtageFilter(e.target.value)}
                    aria-label="Filtrer par étage"
                    className="w-full min-w-[68px] min-h-[32px] px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono-tabular text-slate-800 focus:outline-none focus:border-[#0F2942]"
                  >
                    <option value="TOUS">Tous</option>
                    {['1', '2', '3', '4', '5', '6'].map((fl) => (
                      <option key={fl} value={fl}>
                        Et. {fl}
                      </option>
                    ))}
                  </select>
                </th>
                {canViewAnyDetails && (
                  <>
                    <th className="p-2 font-normal">
                      <input
                        type="text"
                        value={colNom}
                        onChange={(e) => setColNom(e.target.value)}
                        placeholder="Filtrer nom..."
                        aria-label="Filtrer par nom propriétaire"
                        className="w-full min-w-[120px] min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F2942]"
                      />
                    </th>
                    <th className="p-2 font-normal">
                      <input
                        type="text"
                        value={colTel}
                        onChange={(e) => setColTel(e.target.value)}
                        placeholder="Filtrer tél..."
                        aria-label="Filtrer par téléphone"
                        className="w-full min-w-[100px] min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F2942]"
                      />
                    </th>
                  </>
                )}
                <th className="p-2 font-normal">
                  <input
                    type="text"
                    value={colMarqueur}
                    onChange={(e) => setColMarqueur(e.target.value)}
                    placeholder="Marqueur..."
                    aria-label="Filtrer par numéro de marqueur"
                    className="w-full min-w-[95px] min-h-[32px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F2942]"
                  />
                </th>
                <th className="p-2 font-normal">
                  <select
                    value={occupationFilter}
                    onChange={(e) =>
                      setOccupationFilter(e.target.value as OccupationFilter)
                    }
                    aria-label="Filtrer par occupation"
                    className="w-full min-w-[88px] min-h-[32px] px-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0F2942]"
                  >
                    <option value="TOUS">Tous</option>
                    <option value="occupe">Occupé</option>
                    <option value="non_occupe">Vide</option>
                  </select>
                </th>
                <th className="p-2 font-normal">
                  <select
                    value={listeFilter}
                    onChange={(e) => setListeFilter(e.target.value as ListeFilter)}
                    aria-label="Filtrer par état de paiement"
                    className="w-full min-w-[92px] min-h-[32px] px-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0F2942]"
                  >
                    <option value="TOUS">Tous</option>
                    <option value="vert">À jour</option>
                    <option value="rouge">En retard</option>
                  </select>
                </th>
                <th className="p-2 font-normal text-right">
                  {canViewAnyDetails && (
                    <select
                      value={soldeFilter}
                      onChange={(e) =>
                        setSoldeFilter(e.target.value as SoldeFilter)
                      }
                      aria-label="Filtrer par solde"
                      className="w-full min-w-[84px] min-h-[32px] px-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0F2942]"
                    >
                      <option value="TOUS">Tous</option>
                      <option value="positif">&gt; 0 DA</option>
                      <option value="nul">= 0 DA</option>
                      <option value="negatif">&lt; 0 DA</option>
                    </select>
                  )}
                </th>
                <th className="p-2 pr-3.5 font-normal" />
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewAnyDetails ? 10 : 8}
                    className="py-10 px-6 text-center text-sm text-slate-500"
                  >
                    <p>Aucun appartement ne correspond aux filtres actifs.</p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#15385A] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Réinitialiser les filtres</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((apt) => (
                  <tr
                    key={apt.id}
                    onClick={() => onSelectApartment(apt)}
                    className={`h-11 transition-colors cursor-pointer ${
                      apt.isOwnApartment
                        ? 'bg-sky-50/70 hover:bg-sky-100/70'
                        : 'even:bg-slate-50/45 hover:bg-sky-50/60'
                    }`}
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#0F2942] font-mono-tabular text-base">
                          {apt.numero}
                        </span>
                        {apt.isOwnApartment && (
                          <span className="text-xs font-semibold text-[#0F2942]">
                            · Mon lot
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      Bloc {apt.bloc}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700">
                      {apt.etage || '—'}
                    </td>
                    {canViewAnyDetails && (
                      <>
                        <td className="py-2.5 px-3 text-slate-800">
                          {apt.occupantNom || (
                            <span className="text-slate-400">À saisir</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                          {apt.telephone || (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700">
                      {apt.sousCompteurSerie || (
                        <span className="text-slate-400">À saisir</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {apt.statutOccupation === 'occupe' ? 'Occupé' : 'Vide'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          apt.couleurListe === 'vert'
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {apt.couleurListe === 'vert' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        {apt.couleurListe === 'vert' ? 'À jour' : 'En retard'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {apt.soldeElectricite !== null ? (
                        `${apt.soldeElectricite} DA`
                      ) : (
                        <span className="text-xs font-normal text-slate-400">
                          Privé
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <span className="text-xs font-semibold text-[#0F2942] hover:underline">
                        Ouvrir
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Vue Mobile Tactile */}
      <div className="md:hidden bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
        {filteredAndSorted.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <p>Aucun appartement ne correspond à votre recherche.</p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
          </div>
        ) : (
          filteredAndSorted.map((apt) => (
            <button
              key={apt.id}
              type="button"
              onClick={() => onSelectApartment(apt)}
              className={`w-full min-h-[68px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                apt.isOwnApartment
                  ? 'bg-sky-50/70 active:bg-sky-100'
                  : 'hover:bg-slate-50 active:bg-slate-100'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-[#0F2942] font-mono-tabular">
                    Appt {apt.numero}
                  </span>
                  <span className="text-xs text-slate-500">
                    Bloc {apt.bloc} · Étage {apt.etage || '—'}
                  </span>
                  {apt.isOwnApartment && (
                    <span className="text-xs font-semibold text-[#0F2942]">
                      · Mon lot
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {apt.occupantNom ? `${apt.occupantNom} · ` : ''}
                  Marqueur :{' '}
                  <span className="font-mono-tabular">
                    {apt.sousCompteurSerie || '—'}
                  </span>{' '}
                  · {apt.statutOccupation === 'occupe' ? 'Occupé' : 'Vide'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      apt.couleurListe === 'vert'
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {apt.couleurListe === 'vert' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {apt.couleurListe === 'vert' ? 'À jour' : 'En retard'}
                  </span>
                  <div className="text-[11px] font-mono-tabular text-slate-600 mt-0.5">
                    {apt.soldeElectricite !== null
                      ? `${apt.soldeElectricite} DA`
                      : 'Solde privé'}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
