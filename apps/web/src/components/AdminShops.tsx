import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, addDoc, updateDoc, doc, getDoc, setDoc, addDoc as addDocFs, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import AutoTextarea from './ui/AutoTextarea';
import { Search, Phone, CheckCircle2, XCircle, Plus, Pencil, Power, Store, Percent } from 'lucide-react';

interface Shop { id:string; name:string; isActive:boolean; phoneNumbers?:string[]; menu?:Record<string,{price:number;enabled:boolean}>; sharedDiscountPerPerson?:Record<string,number>; defaultCategory?: string | null }

export const AdminShops: React.FC = () => {
  const [shops, setShops] = useState<Shop[]>([]);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Shop | null>(null);
  const [defaultShopId, setDefaultShopId] = useState<string | null>(null);
  const [modal, setModal] = useState<
    | { type:'phones'; shop: Shop; phonesText: string }
    | { type:'addCategory'; shop: Shop; cat: string; price: string; discount: string }
    | { type:'editPrice'; shop: Shop; cat: string; price: string }
    | { type:'editDiscount'; shop: Shop; cat: string; discount: string }
    | null
  >(null);

  const load = async () => {
    const snap = await getDocs(collection(db,'shops'));
  setShops(snap.docs.map(d => ({ id: d.id, name: d.get('name'), isActive: !!d.get('isActive'), phoneNumbers: d.get('phoneNumbers'), menu: d.get('menu'), sharedDiscountPerPerson: d.get('sharedDiscountPerPerson'), defaultCategory: d.get('defaultCategory') })));
    const settingsRef = doc(db,'settings','global');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      const ds = settingsSnap.data() as any;
      setDefaultShopId(ds.defaultShopId || null);
    } else {
      setDefaultShopId(null);
    }
  };
  useEffect(()=> { load(); }, []);

  const create = async () => {
    if (!name) return;
    await addDoc(collection(db,'shops'), { name, isActive:true, phoneNumbers: [] });
    setName('');
    await load();
  };

  const toggle = async (s:Shop) => {
  const next = !s.isActive;
  await updateDoc(doc(db,'shops',s.id), { isActive: next });
  setShops(prev => prev.map(x => x.id===s.id ? { ...x, isActive: next } : x));
  setSelected(sel => sel && sel.id===s.id ? { ...sel, isActive: next } as Shop : sel);
  };
  const addCategory = async (s:Shop) => {
  setModal({ type:'addCategory', shop: s, cat:'', price:'', discount:'' });
  };
  const editPrice = async (s:Shop, cat:string) => {
  setModal({ type:'editPrice', shop:s, cat, price: String(s.menu?.[cat]?.price || 0) });
  };
  const editPhones = async (s:Shop) => {
  const current = (s.phoneNumbers||[]).join(', ');
  setModal({ type:'phones', shop: s, phonesText: current });
  };
  const editDiscount = async (s:Shop, cat:string) => {
  setModal({ type:'editDiscount', shop:s, cat, discount: String(s.sharedDiscountPerPerson?.[cat]||0) });
  };
  const setDefaultCategory = async (s:Shop, cat:string) => {
    await updateDoc(doc(db,'shops',s.id), { defaultCategory: cat });
    setShops(prev => prev.map(x => x.id===s.id ? { ...x, defaultCategory: cat } : x));
    setSelected(sel => sel && sel.id===s.id ? { ...sel, defaultCategory: cat } as Shop : sel);
  };

  const filtered = useMemo(()=> shops.filter(s => s.name.toLowerCase().includes(search.toLowerCase())), [shops, search]);

  const setAsDefault = async (s: Shop) => {
    const settingsRef = doc(db,'settings','global');
    const snap = await getDoc(settingsRef);
    const base: any = { defaultShopId: s.id };
    if (!snap.exists()) {
      const email = auth.currentUser?.email;
      if (email) base.ownerEmail = email.toLowerCase(); // required for bootstrap create per rules
    }
    await setDoc(settingsRef, base, { merge: true });
    setDefaultShopId(s.id);
    try {
      await addDocFs(collection(db,'audit_logs'), { type:'shop_update', shopId: s.id, note:'set as default', by: auth.currentUser?.uid || null, at: serverTimestamp() });
    } catch {}
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-lg tracking-tight flex items-center gap-2"><Store className="h-5 w-5" /> Shops & Categories</h3>
        <div />
      </div>

  <div className="flex flex-wrap gap-2 items-center">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search shops" className="pl-8 pr-3 h-9 rounded border border-slate-300 text-sm bg-white" />
        </div>
        <div className="flex items-center gap-2">
          <input value={name} onChange={e=>setName(e.target.value)} placeholder="New shop" className="border rounded px-2 h-9 text-sm" />
          <button onClick={create} className="px-3 h-9 bg-emerald-600 text-white rounded text-sm inline-flex items-center gap-1"><Plus className="h-4 w-4"/>Add</button>
        </div>
      </div>

      {/* Shop cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map(s => (
          <button key={s.id} onClick={()=>setSelected(s)} className="text-left card p-4 tap">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold">{s.name}</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <Phone className="h-3.5 w-3.5"/> {(s.phoneNumbers||[]).join(', ') || 'No phone numbers'}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className={`px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1 ${s.isActive? 'bg-emerald-100 text-emerald-700':'bg-slate-200 text-slate-700'}`}>
                  {s.isActive? <CheckCircle2 className="h-3.5 w-3.5"/> : <XCircle className="h-3.5 w-3.5"/>}
                  {s.isActive? 'Active':'Inactive'}
                </span>
                {defaultShopId===s.id && (
                  <span className="px-2 py-0.5 rounded text-[10px] bg-indigo-100 text-indigo-700">Default</span>
                )}
              </div>
            </div>
            <div className="text-[11px] text-slate-500 mt-3">
              {s.menu ? `${Object.keys(s.menu).length} categories` : 'No categories yet'}
            </div>
          </button>
        ))}
      </div>

      {/* Modal detail view */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={()=>setSelected(null)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-4" onClick={e=>e.stopPropagation()}>
              <div>
                <div className="font-semibold text-lg break-words">{selected.name}</div>
                <div className="text-[12px] text-slate-500 mt-0.5 break-words">{(selected.phoneNumbers||[]).join(', ') || 'No phone numbers'}</div>
                <div className="mt-3 flex items-center flex-wrap gap-2">
                  <button onClick={()=>editPhones(selected)} className="px-2 py-1 rounded bg-slate-200 text-[12px] inline-flex items-center gap-1"><Pencil className="h-3.5 w-3.5"/>Phones</button>
                  <button onClick={()=>toggle(selected)} className={`px-2 py-1 rounded text-[12px] inline-flex items-center gap-1 ${selected.isActive? 'bg-rose-100 text-rose-700':'bg-emerald-100 text-emerald-700'}`}><Power className="h-3.5 w-3.5"/>{selected.isActive? 'Deactivate':'Activate'}</button>
                  <button onClick={()=>addCategory(selected)} className="px-2 py-1 rounded bg-emerald-600 text-white text-[12px] inline-flex items-center gap-1"><Plus className="h-3.5 w-3.5"/>Category</button>
                </div>
                <div className="mt-2">
                  {defaultShopId===selected.id ? (
                    <span className="px-2 py-1 rounded bg-indigo-600 text-white text-[12px]">Default</span>
                  ) : (
                    <button onClick={()=>setAsDefault(selected)} className="px-2 py-1 rounded bg-indigo-100 text-indigo-700 text-[12px]">Set as Default</button>
                  )}
                </div>
              </div>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-[560px] w-full text-[12px]">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-2 py-2">Category</th>
                    <th className="text-left px-2 py-2">Price</th>
                    <th className="text-left px-2 py-2">Shared Discount</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {selected.menu && Object.keys(selected.menu).map(cat => (
                    <tr key={cat} className="border-t">
                      <td className="px-2 py-1 font-medium flex items-center gap-2">
                        {cat}
                        {defaultShopId===selected.id && selected.defaultCategory===cat && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-100 text-indigo-700">Default</span>
                        )}
                      </td>
                      <td className="px-2 py-1">Rs {selected.menu?.[cat]?.price}</td>
                      <td className="px-2 py-1">Rs {selected.sharedDiscountPerPerson?.[cat]||0}</td>
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        {defaultShopId===selected.id && selected.defaultCategory!==cat && (
                          <button onClick={()=>setDefaultCategory(selected,cat)} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-indigo-100 text-indigo-700 mr-2">Set default</button>
                        )}
                        <button onClick={()=>editPrice(selected,cat)} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-100 hover:bg-slate-200 mr-2">
                          <Pencil className="h-3.5 w-3.5" /> Price
                        </button>
                        <button onClick={()=>editDiscount(selected,cat)} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] bg-slate-100 hover:bg-slate-200">
                          <Percent className="h-3.5 w-3.5" /> Discount
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <button onClick={()=>setSelected(null)} className="w-full px-4 py-2 rounded bg-slate-900 text-white">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* CRUD modals */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center" onClick={()=>setModal(null)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-4 mx-3 sm:mx-0" onClick={e=>e.stopPropagation()}>
            {modal.type==='phones' && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold">Edit phone numbers</h3>
                <p className="text-[12px] text-slate-500">Comma separated or one per line</p>
                <AutoTextarea className="w-full border rounded p-2 text-sm" value={modal.phonesText} onChange={e=>setModal({ ...modal as any, phonesText: (e.target as HTMLTextAreaElement).value })} />
                <div className="flex gap-2">
                  <button className="px-3 py-1.5 rounded bg-slate-200 text-sm" onClick={()=>setModal(null)}>Cancel</button>
                  <button className="px-3 py-1.5 rounded bg-emerald-600 text-white text-sm" onClick={async ()=>{
                    const arr = modal.phonesText.split(/\n|,/).map(x=>x.trim()).filter(Boolean);
                    await updateDoc(doc(db,'shops',modal.shop.id), { phoneNumbers: arr });
                    setShops(prev=> prev.map(x=> x.id===modal.shop.id? { ...x, phoneNumbers: arr } : x));
                    setSelected(sel => sel && sel.id===modal.shop.id ? { ...sel, phoneNumbers: arr } as Shop : sel);
                    setModal(null);
                  }}>Save</button>
                </div>
              </div>
            )}
            {modal.type==='addCategory' && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold">Add category</h3>
                <div className="grid gap-2">
                  <input className="border rounded px-2 h-9 text-sm" placeholder="Category key (e.g. chicken)" value={modal.cat} onChange={e=>setModal({ ...modal, cat: e.target.value })} />
                  <input className="border rounded px-2 h-9 text-sm" placeholder="Price" value={modal.price} onChange={e=>setModal({ ...modal, price: e.target.value })} />
                  <input className="border rounded px-2 h-9 text-sm" placeholder="Shared discount per person (optional)" value={modal.discount} onChange={e=>setModal({ ...modal, discount: e.target.value })} />
                </div>
                <div className="flex gap-2">
                  <button className="px-3 py-1.5 rounded bg-slate-200 text-sm" onClick={()=>setModal(null)}>Cancel</button>
                  <button className="px-3 py-1.5 rounded bg-emerald-600 text-white text-sm" onClick={async ()=>{
                    const cat = modal.cat.trim();
                    const price = Number(modal.price);
                    if (!cat || !Number.isFinite(price)) return;
                    const menu = { ...(modal.shop.menu||{}), [cat]: { price, enabled:true } } as NonNullable<Shop['menu']>;
                    const sdp = { ...(modal.shop.sharedDiscountPerPerson||{}) } as Record<string,number>;
                    if (modal.discount) sdp[cat] = Number(modal.discount);
                    await updateDoc(doc(db,'shops',modal.shop.id), { menu, sharedDiscountPerPerson: sdp });
                    setShops(prev=> prev.map(x=> x.id===modal.shop.id? { ...x, menu, sharedDiscountPerPerson: sdp } : x));
                    setSelected(sel => sel && sel.id===modal.shop.id ? { ...sel, menu, sharedDiscountPerPerson: sdp } as Shop : sel);
                    setModal(null);
                  }}>Add</button>
                </div>
              </div>
            )}
            {modal.type==='editPrice' && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold">Edit price - {modal.cat}</h3>
                <input className="border rounded px-2 h-9 text-sm w-full" value={modal.price} onChange={e=>setModal({ ...modal, price: e.target.value })} />
                <div className="flex gap-2">
                  <button className="px-3 py-1.5 rounded bg-slate-200 text-sm" onClick={()=>setModal(null)}>Cancel</button>
                  <button className="px-3 py-1.5 rounded bg-emerald-600 text-white text-sm" onClick={async ()=>{
                    const price = Number(modal.price);
                    if (!Number.isFinite(price)) return;
                    const menu = { ...(modal.shop.menu||{}), [modal.cat]: { ...(modal.shop.menu?.[modal.cat]||{}), price } } as NonNullable<Shop['menu']>;
                    await updateDoc(doc(db,'shops',modal.shop.id), { menu });
                    setShops(prev=> prev.map(x=> x.id===modal.shop.id? { ...x, menu } : x));
                    setSelected(sel => sel && sel.id===modal.shop.id ? { ...sel, menu } as Shop : sel);
                    setModal(null);
                  }}>Save</button>
                </div>
              </div>
            )}
            {modal.type==='editDiscount' && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold">Edit discount - {modal.cat}</h3>
                <input className="border rounded px-2 h-9 text-sm w-full" value={modal.discount} onChange={e=>setModal({ ...modal, discount: e.target.value })} />
                <div className="flex gap-2">
                  <button className="px-3 py-1.5 rounded bg-slate-200 text-sm" onClick={()=>setModal(null)}>Cancel</button>
                  <button className="px-3 py-1.5 rounded bg-emerald-600 text-white text-sm" onClick={async ()=>{
                    const disc = Number(modal.discount);
                    if (!Number.isFinite(disc)) return;
                    const sdp = { ...(modal.shop.sharedDiscountPerPerson||{}), [modal.cat]: disc } as Record<string,number>;
                    await updateDoc(doc(db,'shops',modal.shop.id), { sharedDiscountPerPerson: sdp });
                    setShops(prev=> prev.map(x=> x.id===modal.shop.id? { ...x, sharedDiscountPerPerson: sdp } : x));
                    setSelected(sel => sel && sel.id===modal.shop.id ? { ...sel, sharedDiscountPerPerson: sdp } as Shop : sel);
                    setModal(null);
                  }}>Save</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};