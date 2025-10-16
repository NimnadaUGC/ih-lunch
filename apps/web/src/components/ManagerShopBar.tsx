import React, { useEffect, useMemo, useState } from 'react';
import DropdownSelect from './ui/DropdownSelect';
import { db } from '../lib/firebase';
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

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
    <div className="rounded border border-slate-200 p-4 bg-white text-[12px] text-slate-700 space-y-4">
      <div className="space-y-4">
        {/* Shop */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wide text-slate-600">Shop</span>
            {saving && <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-400" />}
            {!saving && savedAt>0 && Date.now()-savedAt < 2500 && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
          </div>
          <DropdownSelect
            disabled={!canChangeShop || loading}
            value={localShop}
            onChange={onChangeShop}
            options={shops.map(s=>({ value:s.id, label:s.name }))}
            placeholder="Select shop"
            size="sm"
          />
          <div className="text-[10px] text-slate-500">
            {disabled ? 'Poll not open' : !canChangeShop ? 'Locked after first single vote' : 'Temporary for this poll only (does not change admin default)'}
          </div>
        </div>
        {/* Category */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wide text-slate-600">Default Category</span>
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
            <div className="text-[10px] text-slate-500 flex-1">
              {disabled ? 'Poll not open' : !canChangeDefaultCat ? 'Locked after first single vote' : (localCat ? 'Override for this poll only' : 'Using shop default (no override)')}
            </div>
            {localCat && canChangeDefaultCat && (
              <button 
                onClick={clearOverride} 
                className="text-[10px] px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors shrink-0"
              >
                Clear override
              </button>
            )}
          </div>
        </div>
      </div>
      {/* State Badge */}
      <div className="pt-1 flex items-center gap-2">
        <span className="text-[11px] text-slate-600">State:</span>
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
          pollState === 'open' ? 'bg-emerald-100 text-emerald-700' :
          pollState === 'closing_soon' ? 'bg-amber-100 text-amber-700' :
          pollState === 'closed' ? 'bg-slate-200 text-slate-700' :
          pollState === 'ordered' ? 'bg-blue-100 text-blue-700' :
          pollState === 'en_route' ? 'bg-purple-100 text-purple-700' :
          pollState === 'delivered' ? 'bg-emerald-100 text-emerald-700' :
          'bg-slate-100 text-slate-600'
        }`}>
          {(pollState||'').replace('_',' ')||'—'}
        </span>
      </div>
      {error && <div className="flex items-center gap-1 text-[11px] text-rose-600"><AlertCircle className="h-3 w-3" />{error}</div>}
    </div>
  );
};

export default ManagerShopBar;

