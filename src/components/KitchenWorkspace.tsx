import { useEffect, useMemo, useState } from "react";
import { openLifeSpaceDB } from "../lib/database";
import { Plus, Trash2, Copy, Search, ShoppingBasket, Package, BookOpen } from "lucide-react";

type InventoryItem = { id: string; item: string; quantity: number; unit: string; minimum: number; updatedAt: number };
type Ingredient = { item: string; quantity: number; unit: string };
type Recipe = { id: string; name: string; ingredients: Ingredient[]; instructions: string; comments: string; category: string; updatedAt: number };
type GroceryItem = { id: string; item: string; quantity: number; unit: string; checked: boolean; updatedAt: number };
const STORES = { inventory: "kitchen-inventory", recipes: "kitchen-recipes", grocery: "kitchen-grocery" } as const;
const CATEGORIES = ["Breakfast", "Main Course", "Snacks", "Desserts", "Drinks", "Soups & Salads", "Sides", "Baking", "Other"];
const UNITS = ["g", "kg", "nos", "l", "ml", "pack", "bunch", "tbsp", "tsp", "cup"];
const id = () => crypto.randomUUID();
async function read<T>(store: string): Promise<T[]> {
  const db = await openLifeSpaceDB();
  try { return await new Promise((resolve, reject) => { const r = db.transaction(store, "readonly").objectStore(store).getAll(); r.onsuccess = () => resolve(r.result as T[]); r.onerror = () => reject(r.error); }); }
  finally { db.close(); }
}
async function write(store: string, value: unknown) {
  const db = await openLifeSpaceDB();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put(value); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); }
  finally { db.close(); }
}
async function remove(store: string, key: string) {
  const db = await openLifeSpaceDB();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).delete(key); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); }
  finally { db.close(); }
}
const clean = (v: string) => v.trim().toLocaleLowerCase();
export default function KitchenWorkspace() {
  const [tab, setTab] = useState<"inventory"|"recipes"|"grocery">("inventory");
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [grocery, setGrocery] = useState<GroceryItem[]>([]);
  const [error, setError] = useState("");
  const [item, setItem] = useState(""); const [qty, setQty] = useState("1"); const [unit, setUnit] = useState("nos"); const [minimum, setMinimum] = useState("1");
  const [recipeName, setRecipeName] = useState(""); const [category, setCategory] = useState("Main Course");
  const [ingredientsText, setIngredientsText] = useState(""); const [instructions, setInstructions] = useState(""); const [comments, setComments] = useState("");
  const [search, setSearch] = useState(""); const [availableOnly, setAvailableOnly] = useState(false);
  const [groceryName, setGroceryName] = useState(""); const [groceryQty, setGroceryQty] = useState("1"); const [groceryUnit, setGroceryUnit] = useState("nos");
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe|null>(null);
  const refresh = async () => { const [a,b,c] = await Promise.all([read<InventoryItem>(STORES.inventory),read<Recipe>(STORES.recipes),read<GroceryItem>(STORES.grocery)]); setInventory(a.sort((x,y)=>x.item.localeCompare(y.item))); setRecipes(b.sort((x,y)=>x.name.localeCompare(y.name))); setGrocery(c.sort((x,y)=>Number(x.checked)-Number(y.checked))); };
  useEffect(()=>{ refresh().catch(()=>setError("Could not open kitchen storage.")); },[]);
  const low = inventory.filter(x=>x.quantity>0 && x.quantity<=x.minimum);
  const out = inventory.filter(x=>x.quantity<=0);
  const addInventory = async () => { if(!item.trim() || !Number.isFinite(Number(qty)) || Number(qty)<0) return; const old=inventory.find(x=>clean(x.item)===clean(item)); await write(STORES.inventory,{id:old?.id??id(),item:item.trim(),quantity:Number(qty),unit,minimum:Math.max(0,Number(minimum)||0),updatedAt:Date.now()}); setItem(""); setQty("1"); await refresh(); };
  const addRunouts = async () => { for(const x of out) if(!grocery.some(g=>clean(g.item)===clean(x.item)&&!g.checked)) await write(STORES.grocery,{id:id(),item:x.item,quantity:1,unit:x.unit,checked:false,updatedAt:Date.now()}); await refresh(); };
  const addGrocery = async () => { if(!groceryName.trim())return; await write(STORES.grocery,{id:id(),item:groceryName.trim(),quantity:Math.max(1,Number(groceryQty)||1),unit:groceryUnit,checked:false,updatedAt:Date.now()}); setGroceryName(""); await refresh(); };
  const addRecipe = async () => { if(!recipeName.trim())return; const ingredients=ingredientsText.split("\n").map(line=>{const [name,amount="1",measure="nos"]=line.split("|").map(s=>s.trim()); return {item:name,quantity:Number(amount)||1,unit:measure};}).filter(x=>x.item); await write(STORES.recipes,{id:id(),name:recipeName.trim(),ingredients,instructions,comments,category,updatedAt:Date.now()}); setRecipeName("");setIngredientsText("");setInstructions("");setComments("");await refresh(); };
  const matching = useMemo(()=>recipes.filter(r=>{ const q=clean(search); const text=[r.name,r.category,...r.ingredients.map(i=>i.item)].join(" ").toLocaleLowerCase(); if(q&&!text.includes(q))return false; if(availableOnly&&!r.ingredients.every(i=>inventory.some(v=>clean(v.item)===clean(i.item)&&v.quantity>=i.quantity)))return false; return true;}),[recipes,search,availableOnly,inventory]);
  const missing = (r:Recipe) => r.ingredients.filter(i=>!inventory.some(v=>clean(v.item)===clean(i.item)&&v.quantity>=i.quantity));
  const addMissing = async (r:Recipe) => { for(const x of missing(r)) if(!grocery.some(g=>clean(g.item)===clean(x.item)&&!g.checked)) await write(STORES.grocery,{id:id(),item:x.item,quantity:x.quantity,unit:x.unit,checked:false,updatedAt:Date.now()}); await refresh(); setSelectedRecipe(null);setTab("grocery"); };
  const copyList = async () => { const text=grocery.filter(x=>!x.checked).map(x=>`- ${x.item} — ${x.quantity} ${x.unit}`).join("\n") || "Grocery list is empty."; try { await navigator.clipboard.writeText(text); setError("Grocery list copied."); } catch { setError(text); } };
  const buy = async (g:GroceryItem) => { await write(STORES.grocery,{...g,checked:!g.checked,updatedAt:Date.now()}); if(!g.checked){const stock=inventory.find(x=>clean(x.item)===clean(g.item));if(stock)await write(STORES.inventory,{...stock,quantity:stock.quantity+g.quantity,updatedAt:Date.now()});} await refresh(); };
  return <div className="kitchen">
    <div className="kitchen-stats"><span>{inventory.length} ITEMS</span><span className={low.length+out.length?"kitchen-warning":""}>{low.length} LOW · {out.length} OUT</span><span>{recipes.length} RECIPES</span><span>{grocery.filter(x=>!x.checked).length} TO BUY</span></div>
    <nav className="kitchen-tabs">{(["inventory","recipes","grocery"] as const).map(t=><button className={tab===t?"active":""} onClick={()=>setTab(t)} key={t}>{t==="inventory"?<Package size={15}/>:t==="recipes"?<BookOpen size={15}/>:<ShoppingBasket size={15}/>} {t.toUpperCase()}</button>)}</nav>
    {error&&<p className="kitchen-message">{error}</p>}
    {tab==="inventory"&&<section className="kitchen-panel"><h2>Kitchen inventory</h2><p className="kitchen-muted">Keep track of what you have and what is running low.</p><div className="kitchen-form"><input placeholder="Item name" value={item} onChange={e=>setItem(e.target.value)}/><input type="number" min="0" placeholder="Quantity" value={qty} onChange={e=>setQty(e.target.value)}/><select value={unit} onChange={e=>setUnit(e.target.value)}>{UNITS.map(u=><option key={u}>{u}</option>)}</select><input type="number" min="0" title="Alert when quantity reaches this level" value={minimum} onChange={e=>setMinimum(e.target.value)}/><button onClick={addInventory}><Plus size={15}/> ADD / UPDATE</button></div><p className="kitchen-hint">The last number is the low-stock threshold.</p>{inventory.length===0?<p className="kitchen-empty">YOUR PANTRY IS WAITING TO BE FILLED</p>:<div className="kitchen-list">{inventory.map(x=><div className="kitchen-row" key={x.id}><div><strong>{x.item}</strong><small>{x.quantity} {x.unit} · alert at {x.minimum} {x.unit}</small></div><span className={x.quantity<=0?"stock-out":x.quantity<=x.minimum?"stock-low":"stock-ok"}>{x.quantity<=0?"OUT":x.quantity<=x.minimum?"LOW":"IN STOCK"}</span><button aria-label={`Delete ${x.item}`} onClick={()=>remove(STORES.inventory,x.id).then(refresh)}><Trash2 size={15}/></button></div>)}</div>}{out.length>0&&<button className="kitchen-secondary" onClick={addRunouts}>ADD OUT-OF-STOCK ITEMS TO GROCERY LIST</button>}</section>}
    {tab==="recipes"&&<section className="kitchen-panel"><h2>Recipe collection</h2><div className="kitchen-form kitchen-recipe-form"><input placeholder="Recipe name" value={recipeName} onChange={e=>setRecipeName(e.target.value)}/><select value={category} onChange={e=>setCategory(e.target.value)}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select><textarea placeholder={"Ingredients — one per line: item | quantity | unit\nExample: Tomato | 200 | g"} value={ingredientsText} onChange={e=>setIngredientsText(e.target.value)}/><textarea placeholder="Cooking instructions" value={instructions} onChange={e=>setInstructions(e.target.value)}/><textarea placeholder="Personal comments / self notes" value={comments} onChange={e=>setComments(e.target.value)}/><button onClick={addRecipe}><Plus size={15}/> SAVE RECIPE</button></div><div className="kitchen-search"><Search size={16}/><input placeholder="Search recipes or ingredients..." value={search} onChange={e=>setSearch(e.target.value)}/><label><input type="checkbox" checked={availableOnly} onChange={e=>setAvailableOnly(e.target.checked)}/> Only recipes I can make</label></div><div className="kitchen-recipe-grid">{matching.map(r=><button className="kitchen-recipe-card" key={r.id} onClick={()=>setSelectedRecipe(r)}><small>{r.category}</small><strong>{r.name}</strong><span>{missing(r).length?`${missing(r).length} MISSING INGREDIENT(S)`:"ALL INGREDIENTS AVAILABLE"}</span></button>)}</div>{matching.length===0&&<p className="kitchen-empty">NO MATCHING RECIPES</p>}</section>}
    {tab==="grocery"&&<section className="kitchen-panel"><h2>Grocery list</h2><div className="kitchen-form"><input placeholder="Add an item" value={groceryName} onChange={e=>setGroceryName(e.target.value)}/><input type="number" min="1" value={groceryQty} onChange={e=>setGroceryQty(e.target.value)}/><select value={groceryUnit} onChange={e=>setGroceryUnit(e.target.value)}>{UNITS.map(u=><option key={u}>{u}</option>)}</select><button onClick={addGrocery}><Plus size={15}/> ADD ITEM</button></div><div className="kitchen-list">{grocery.map(g=><div className={`kitchen-row ${g.checked?"is-checked":""}`} key={g.id}><label><input type="checkbox" checked={g.checked} onChange={()=>buy(g)}/><span><strong>{g.item}</strong><small>{g.quantity} {g.unit}</small></span></label><button aria-label={`Delete ${g.item}`} onClick={()=>remove(STORES.grocery,g.id).then(refresh)}><Trash2 size={15}/></button></div>)}</div><button className="kitchen-secondary" onClick={copyList}><Copy size={15}/> COPY GROCERY LIST AS TEXT</button></section>}
    {selectedRecipe&&<div className="kitchen-modal-backdrop" onClick={()=>setSelectedRecipe(null)}><article className="kitchen-modal" onClick={e=>e.stopPropagation()}><button className="kitchen-modal-close" onClick={()=>setSelectedRecipe(null)}>CLOSE ×</button><small>{selectedRecipe.category}</small><h2>{selectedRecipe.name}</h2><h3>INGREDIENTS</h3><ul>{selectedRecipe.ingredients.map((x,i)=>{const miss=missing(selectedRecipe).some(m=>clean(m.item)===clean(x.item));return <li key={i} className={miss?"missing-ingredient":""}>{x.item} — {x.quantity} {x.unit}{miss?" · MISSING":""}</li>;})}</ul>{missing(selectedRecipe).length>0&&<button className="kitchen-secondary" onClick={()=>addMissing(selectedRecipe)}>ADD MISSING INGREDIENTS TO GROCERY LIST</button>}<h3>INSTRUCTIONS</h3><p>{selectedRecipe.instructions||"No instructions added."}</p><h3>MY NOTES</h3><p>{selectedRecipe.comments||"No personal notes."}</p><button className="kitchen-secondary" onClick={()=>{if(window.confirm("Delete this recipe?"))remove(STORES.recipes,selectedRecipe.id).then(()=>{setSelectedRecipe(null);refresh();});}}>DELETE RECIPE</button></article></div>}
  </div>;
}
