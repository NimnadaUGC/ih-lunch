import React, { useEffect, useMemo, useState } from 'react';
import DropdownSelect from './ui/DropdownSelect';
import { db } from '../lib/firebase';
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from './ui/Button';

type Props = {
  pollId: string;
  shopId?: string | null;
  defaultCategory?: string | null;
  pollState?: string;
  counts?: { brought?:number; shared?:number; single?:number } | null;
};

interface ShopLite { id:string; name:string; menu?:Record<string,{price:number;enabled:boolean}>; defaultCategory?:string|null }

const ManagerShopBar: React.FC<Props> = ({ pollId, shopId, defaultCategory, pollState, counts }) => {
  const [shops, setShops] = useState<ShopLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState(0);
  const [localShop, setLocalShop] = useState<string | ''>(shopId || '');
  const [localCat, setLocalCat] = useState<string | ''>(defaultCategory || '');

  // Lock logic: only open state; lock both after first SINGLE vote
  const singleVotes = (counts?.single||0);
  const disabled = pollState !== 'open';
  const canChangeShop = !disabled && singleVotes === 0;
  const canChangeDefaultCat = !disabled && singleVotes === 0;

  useEffect(()=> setLocalShop(shopId || ''), [shopId]);
  useEffect(()=> setLocalCat(defaultCategory || ''), [defaultCategory]);

  const loadShops = async () => {
    setLoading(true); setError('');
    try {
      const snap = await getDocs(collection(db,'shops'));
      const list: ShopLite[] = snap.docs.map(d => ({ id:d.id, name:String(d.get('name')||d.id), menu:d.get('menu'), defaultCategory:d.get('defaultCategory') }));
      setShops(list.sort((a,b)=> a.name.localeCompare(b.name)));
    } catch (e:any) { setError(e?.message || 'Failed to load shops'); }
    finally { setLoading(false); }
  };
  useEffect(()=> { loadShops(); }, []);

  const currentShop = useMemo(()=> shops.find(s => s.id===localShop) || null, [shops, localShop]);
  const categories = useMemo(()=> currentShop ? Object.keys(currentShop.menu||{}) : [], [currentShop]);

  // Ensure category displays fallback (shop default -> first) when none selected
  useEffect(()=> {
    if (!currentShop) { setLocalCat(''); return; }
    const preferred = currentShop.defaultCategory && categories.includes(currentShop.defaultCategory)
      ? currentShop.defaultCategory
      : (categories[0]||'');
    if ((localCat && !categories.includes(localCat)) || (!localCat && preferred)) {
      setLocalCat(preferred);
    }
  }, [currentShop, categories, localCat]);

  const save = async (changes: Partial<{ shopId:string|null; defaultCategory:string|null }>) => {
    setSaving(true); setError('');
    try {
      const ref = doc(db,'polls', pollId);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Poll not found');
      await updateDoc(ref, changes as any);
      setSavedAt(Date.now());
    } catch (e:any) { setError(e?.message || 'Failed to update'); }
    finally { setSaving(false); }
  };

  const onChangeShop = async (val:string) => {
    setLocalShop(val);
    const newShop = shops.find(s => s.id===val) || null;
    const fallback = newShop ? ((newShop.defaultCategory && Object.keys(newShop.menu||{}).includes(newShop.defaultCategory)) ? newShop.defaultCategory : (Object.keys(newShop.menu||{})[0]||'')) : '';
    setLocalCat(fallback);
    await save({ shopId: val || null, defaultCategory: null });
  };
  const onChangeCat = async (val:string) => {
    setLocalCat(val);
    await save({ defaultCategory: val || null });
  };
  const clearOverride = async () => {
    setLocalCat('');
    await save({ defaultCategory: null });
  };

  return (
    <div className="glass-panel glass-tone-emerald p-5 text-[12px] space-y-5">
      <div className="space-y-4">
        {/* Shop */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Shop</span>
            {saving && <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-200" />}
            {!saving && savedAt>0 && Date.now()-savedAt < 2500 && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />}
          </div>
          <DropdownSelect
            disabled={!canChangeShop || loading}
            value={localShop}
            onChange={onChangeShop}
            options={shops.map(s=>({ value:s.id, label:s.name }))}
            placeholder="Select shop"
            size="sm"
          />
          <div className="text-[10px] text-slate-200/70">
            {disabled ? 'Poll not open' : !canChangeShop ? 'Locked after first single vote' : 'Temporary for this poll only (does not change admin default)'}
          </div>
        </div>
        {/* Category */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Default Category</span>
          </div>
          <DropdownSelect
            disabled={!canChangeDefaultCat || !currentShop || saving}
            value={localCat}
            onChange={onChangeCat}
            options={currentShop ? categories.map(c=>({ value:c, label:c })) : []}
            placeholder={currentShop? 'Select' : '—'}
            size="sm"
          />
          <div className="flex items-center gap-2">
            <div className="text-[10px] text-slate-200/70 flex-1">
              {disabled ? 'Poll not open' : !canChangeDefaultCat ? 'Locked after first single vote' : (localCat ? 'Override for this poll only' : 'Using shop default (no override)')}
            </div>
            {localCat && canChangeDefaultCat && (
              <Button
                onClick={clearOverride}
                size="sm"
                variant="outline"
                className="text-[11px] px-3 py-1 shrink-0"
              >
                Clear override
              </Button>
            )}
          </div>
        </div>
      </div>
      {/* State Badge */}
      <div className="pt-1 flex items-center gap-2">
        <span className="text-[11px] text-slate-200/70">State:</span>
        <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider glass-chip glass-chip-on-dark ${
          pollState === 'open' ? 'border-emerald-300/60 text-emerald-100 bg-emerald-500/20' :
          pollState === 'closing_soon' ? 'border-amber-300/50 text-amber-100 bg-amber-500/20' :
          pollState === 'closed' ? 'border-white/30 text-slate-200 bg-white/10' :
          pollState === 'ordered' ? 'border-sky-300/60 text-sky-100 bg-sky-500/20' :
          pollState === 'en_route' ? 'border-indigo-300/60 text-indigo-100 bg-indigo-500/20' :
          pollState === 'delivered' ? 'border-emerald-300/60 text-emerald-100 bg-emerald-500/20' :
          'border-white/20 text-slate-200 bg-white/10'
        }`}>
          {(pollState||'').replace('_',' ')||'—'}
        </span>
      </div>
      {error && <div className="flex items-center gap-1 text-[11px] text-rose-100 bg-rose-500/20 border border-rose-400/30 rounded-2xl px-3 py-2"><AlertCircle className="h-3 w-3" />{error}</div>}
    </div>
  );
};

export default ManagerShopBar;
