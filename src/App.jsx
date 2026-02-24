import { useState, useEffect, useRef } from "react";
import { initializeApp } from "firebase/app";
import {
  getFirestore, collection, onSnapshot, addDoc, updateDoc,
  deleteDoc, doc
} from "firebase/firestore";

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBzbYCdS5XwXcCSqp8iI7n78P5cVsSS134",
  authDomain: "my-pantry-8f31e.firebaseapp.com",
  projectId: "my-pantry-8f31e",
  storageBucket: "my-pantry-8f31e.firebasestorage.app",
  messagingSenderId: "681569265915",
  appId: "1:681569265915:web:045011e384e6ca8d4fe85e"
};

let db;
try {
  const app = initializeApp(FIREBASE_CONFIG);
  db = getFirestore(app);
} catch (e) {
  console.error("Firebase init error:", e);
}

const categories = ["Pantry", "Fridge", "Freezer"];

const categoryColors = {
  Pantry: { bg: "#FEF3C7", accent: "#D97706", dot: "#F59E0B" },
  Fridge: { bg: "#DBEAFE", accent: "#1D4ED8", dot: "#3B82F6" },
  Freezer: { bg: "#E0F2FE", accent: "#0369A1", dot: "#0EA5E9" },
};

function useLocalStorage(key, initial) {
  const [val, setVal] = useState(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : initial; }
    catch { return initial; }
  });
  const set = (v) => {
    const next = typeof v === "function" ? v(val) : v;
    setVal(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [val, set];
}

function QtyEditor({ item, colors, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(item.qty));
  const inputRef = useRef(null);
  const commit = () => {
    const n = parseInt(draft);
    if (!isNaN(n) && n > 0) onUpdate(n);
    else setDraft(String(item.qty));
    setEditing(false);
  };
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  if (editing) return (
    <input ref={inputRef} value={draft} type="number" min="1"
      onChange={(e) => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setDraft(String(item.qty)); setEditing(false); } }}
      style={{ width: 52, padding: "4px 8px", border: `2px solid ${colors.accent}`, borderRadius: 6, fontSize: 13, fontWeight: "bold", textAlign: "center", fontFamily: "Georgia, serif", outline: "none", background: colors.bg, color: colors.accent }}
    />
  );
  return (
    <div onClick={() => { setDraft(String(item.qty)); setEditing(true); }} title="Click to edit quantity"
      style={{ background: colors.bg, color: colors.accent, borderRadius: 6, padding: "4px 10px", fontSize: 13, fontWeight: "bold", minWidth: 36, textAlign: "center", cursor: "text", border: "2px solid transparent", transition: "border-color 0.15s", userSelect: "none" }}
      onMouseEnter={(e) => e.currentTarget.style.borderColor = colors.accent}
      onMouseLeave={(e) => e.currentTarget.style.borderColor = "transparent"}
    >{item.qty}</div>
  );
}

function SyncDot({ status }) {
  const colorMap = { connected: "#22C55E", connecting: "#F59E0B", error: "#EF4444" };
  const labelMap = { connected: "Synced", connecting: "Connecting...", error: "Offline" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#888" }}>
      <div style={{ width: 7, height: 7, borderRadius: "50%", background: colorMap[status] }} />
      {labelMap[status]}
    </div>
  );
}

export default function PantryApp() {
  const [items, setItems] = useState([]);
  const [shoppingList, setShoppingList] = useState([]);
  const [history, setHistory] = useLocalStorage("pantry_history_v3", []);
  const [syncStatus, setSyncStatus] = useState("connecting");

  const [inputName, setInputName] = useState("");
  const [inputQty, setInputQty] = useState(1);
  const [inputCat, setInputCat] = useState("Pantry");
  const [suggestions, setSuggestions] = useState([]);
  const [activeTab, setActiveTab] = useState("pantry");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [filterCat, setFilterCat] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [newShopItem, setNewShopItem] = useState("");
  const [shopSuggestions, setShopSuggestions] = useState([]);
  const chatEndRef = useRef(null);
  const nameInputRef = useRef(null);

  useEffect(() => {
    if (!db) return;
    const unsubItems = onSnapshot(
      collection(db, "pantry_items"),
      (snap) => { setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setSyncStatus("connected"); },
      () => setSyncStatus("error")
    );
    const unsubShop = onSnapshot(
      collection(db, "shopping_list"),
      (snap) => setShoppingList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return () => { unsubItems(); unsubShop(); };
  }, []);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages]);

  const addItem = async () => {
    if (!inputName.trim() || !db) return;
    const name = inputName.trim();
    const existing = items.find((i) => i.name.toLowerCase() === name.toLowerCase() && i.category === inputCat);
    if (existing) {
      await updateDoc(doc(db, "pantry_items", existing.id), { qty: existing.qty + inputQty });
    } else {
      await addDoc(collection(db, "pantry_items"), { name, qty: inputQty, category: inputCat, createdAt: Date.now() });
    }
    if (!history.includes(name)) setHistory((p) => [name, ...p].slice(0, 100));
    setInputName(""); setInputQty(1); setSuggestions([]);
    nameInputRef.current?.focus();
  };

  const updateQty = (id, newQty) => updateDoc(doc(db, "pantry_items", id), { qty: newQty });
  const consumeItem = async (item) => {
    if (item.qty <= 1) await deleteDoc(doc(db, "pantry_items", item.id));
    else await updateDoc(doc(db, "pantry_items", item.id), { qty: item.qty - 1 });
  };
  const removeItem = (id) => deleteDoc(doc(db, "pantry_items", id));

  const addToShoppingList = async (name) => {
    const n = (name || newShopItem).trim();
    if (!n || !db) return;
    if (!shoppingList.find((s) => s.name.toLowerCase() === n.toLowerCase())) {
      await addDoc(collection(db, "shopping_list"), { name: n, checked: false, createdAt: Date.now() });
    }
    if (!name) { setNewShopItem(""); setShopSuggestions([]); }
  };

  const toggleShopItem = (item) => updateDoc(doc(db, "shopping_list", item.id), { checked: !item.checked });
  const removeShopItem = (id) => deleteDoc(doc(db, "shopping_list", id));

  const moveToInventory = async (shopItem) => {
    const existing = items.find((i) => i.name.toLowerCase() === shopItem.name.toLowerCase());
    if (existing) {
      await updateDoc(doc(db, "pantry_items", existing.id), { qty: existing.qty + 1 });
    } else {
      await addDoc(collection(db, "pantry_items"), { name: shopItem.name, qty: 1, category: "Pantry", createdAt: Date.now() });
    }
    await deleteDoc(doc(db, "shopping_list", shopItem.id));
    if (!history.includes(shopItem.name)) setHistory((p) => [shopItem.name, ...p].slice(0, 100));
  };

  const clearCheckedShop = async () => {
    const checked = shoppingList.filter((s) => s.checked);
    await Promise.all(checked.map((s) => deleteDoc(doc(db, "shopping_list", s.id))));
  };

  const handleNameChange = (e) => {
    const v = e.target.value; setInputName(v);
    setSuggestions(v.length > 1 ? history.filter((h) => h.toLowerCase().includes(v.toLowerCase())).slice(0, 5) : []);
  };
  const handleShopNameChange = (e) => {
    const v = e.target.value; setNewShopItem(v);
    setShopSuggestions(v.length > 1 ? history.filter((h) => h.toLowerCase().includes(v.toLowerCase())).slice(0, 5) : []);
  };

  const filteredItems = items.filter((i) => {
    const catMatch = filterCat === "All" || i.category === filterCat;
    const searchMatch = !searchQuery || i.name.toLowerCase().includes(searchQuery.toLowerCase());
    return catMatch && searchMatch;
  });
  const groupedItems = categories.reduce((acc, cat) => {
    acc[cat] = filteredItems.filter((i) => i.category === cat);
    return acc;
  }, {});

  const sendChat = async () => {
    if (!chatInput.trim() || isLoading) return;
    const userMsg = chatInput.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", content: userMsg }]);
    setIsLoading(true);
    const pantryList = items.map((i) => `${i.qty}x ${i.name} (${i.category})`).join(", ");
    const systemPrompt = `You are a helpful kitchen assistant. The user's current pantry/fridge/freezer inventory is:\n${pantryList || "Nothing in inventory yet."}\n\nHelp them with recipe ideas, meal planning, and cooking questions. Be concise, friendly, and specific. When suggesting recipes, list which ingredients they have and flag anything missing. If they ask for a shopping list, use a simple bullet list.`;
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514", max_tokens: 1000,
          system: systemPrompt,
          messages: [...chatMessages.map((m) => ({ role: m.role, content: m.content })), { role: "user", content: userMsg }],
        }),
      });
      const data = await res.json();
      setChatMessages((prev) => [...prev, { role: "assistant", content: data.content?.[0]?.text || "Sorry, try again." }]);
    } catch {
      setChatMessages((prev) => [...prev, { role: "assistant", content: "Something went wrong. Please try again." }]);
    }
    setIsLoading(false);
  };

  const inputStyle = { padding: "10px 14px", border: "1.5px solid #E5E5E0", borderRadius: 6, fontSize: 14, fontFamily: "Georgia, serif", outline: "none", background: "#FAFAF7", boxSizing: "border-box" };

  const tabs = [
    { id: "pantry", label: "Inventory" },
    { id: "shopping", label: `Shopping${shoppingList.length > 0 ? ` (${shoppingList.length})` : ""}` },
    { id: "chef", label: "Ask Chef" },
  ];

  return (
    <div style={{ fontFamily: "'Georgia', serif", minHeight: "100vh", background: "#FAFAF7", color: "#1C1C1C" }}>
      <div style={{ background: "#1C1C1C", color: "#FAFAF7", padding: "20px 32px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "3px solid #D97706", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 4, color: "#D97706", textTransform: "uppercase", marginBottom: 4 }}>Kitchen Intelligence</div>
          <div style={{ fontSize: 28, fontWeight: "bold", letterSpacing: -1 }}>Pantry</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
          <SyncDot status={syncStatus} />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {tabs.map((tab) => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{ padding: "8px 18px", border: "none", cursor: "pointer", fontFamily: "Georgia, serif", fontSize: 13, background: activeTab === tab.id ? "#D97706" : "transparent", color: activeTab === tab.id ? "#fff" : "#888", borderRadius: 4, transition: "all 0.2s" }}>{tab.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 860, margin: "0 auto", padding: "32px 20px" }}>

        {activeTab === "pantry" && (
          <>
            <div style={{ background: "#fff", border: "1px solid #E5E5E0", borderRadius: 8, padding: 24, marginBottom: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
              <div style={{ fontSize: 11, letterSpacing: 3, color: "#888", textTransform: "uppercase", marginBottom: 14 }}>Add to Inventory</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", position: "relative" }}>
                <div style={{ flex: 1, minWidth: 200, position: "relative" }}>
                  <input ref={nameInputRef} value={inputName} onChange={handleNameChange}
                    onKeyDown={(e) => e.key === "Enter" && addItem()}
                    placeholder="e.g. block of cheddar cheese"
                    style={{ ...inputStyle, width: "100%" }} />
                  {suggestions.length > 0 && (
                    <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid #E5E5E0", borderRadius: 6, zIndex: 10, boxShadow: "0 4px 12px rgba(0,0,0,0.1)", marginTop: 2 }}>
                      {suggestions.map((s, i) => (
                        <div key={i} onClick={() => { setInputName(s); setSuggestions([]); nameInputRef.current?.focus(); }}
                          style={{ padding: "9px 14px", cursor: "pointer", fontSize: 13, borderBottom: i < suggestions.length - 1 ? "1px solid #F0F0EA" : "none" }}
                          onMouseEnter={(e) => e.target.style.background = "#F5F5F0"}
                          onMouseLeave={(e) => e.target.style.background = "transparent"}
                        >{s}</div>
                      ))}
                    </div>
                  )}
                </div>
                <input type="number" min="1" value={inputQty} onChange={(e) => setInputQty(Math.max(1, parseInt(e.target.value) || 1))} style={{ ...inputStyle, width: 70 }} />
                <select value={inputCat} onChange={(e) => setInputCat(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  {categories.map((c) => <option key={c}>{c}</option>)}
                </select>
                <button onClick={addItem} style={{ padding: "10px 24px", background: "#1C1C1C", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13, fontFamily: "Georgia, serif" }}>+ Add</button>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ position: "relative", flex: 1, minWidth: 180 }}>
                <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#bbb", fontSize: 14, pointerEvents: "none" }}>üîç</span>
                <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search inventory..." style={{ ...inputStyle, width: "100%", paddingLeft: 36 }} />
                {searchQuery && <button onClick={() => setSearchQuery("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#aaa", fontSize: 18, padding: 0, lineHeight: 1 }}>√ó</button>}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["All", ...categories].map((cat) => (
                  <button key={cat} onClick={() => setFilterCat(cat)} style={{ padding: "7px 14px", border: "1.5px solid", borderColor: filterCat === cat ? "#1C1C1C" : "#E5E5E0", borderRadius: 20, cursor: "pointer", fontSize: 12, fontFamily: "Georgia, serif", background: filterCat === cat ? "#1C1C1C" : "#fff", color: filterCat === cat ? "#fff" : "#555", transition: "all 0.15s", whiteSpace: "nowrap" }}>{cat}</button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: "#aaa", whiteSpace: "nowrap" }}>{filteredItems.length} of {items.length}</div>
            </div>

            {categories.map((cat) => {
              const catItems = groupedItems[cat];
              if ((filterCat !== "All" && filterCat !== cat) || catItems.length === 0) return null;
              const colors = categoryColors[cat];
              return (
                <div key={cat} style={{ marginBottom: 24 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: colors.dot }} />
                    <div style={{ fontSize: 11, letterSpacing: 3, color: colors.accent, textTransform: "uppercase", fontWeight: "bold" }}>{cat}</div>
                    <div style={{ fontSize: 11, color: "#aaa" }}>({catItems.length})</div>
                  </div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {catItems.map((item) => (
                      <div key={item.id} style={{ background: "#fff", border: "1px solid #E5E5E0", borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 1px 3px rgba(0,0,0,0.03)", transition: "box-shadow 0.15s" }}
                        onMouseEnter={(e) => e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.08)"}
                        onMouseLeave={(e) => e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.03)"}
                      >
                        <QtyEditor item={item} colors={colors} onUpdate={(n) => updateQty(item.id, n)} />
                        <div style={{ flex: 1, fontSize: 14 }}>{item.name}</div>
                        <button onClick={() => consumeItem(item)} style={{ padding: "5px 12px", background: "#F5F5F0", border: "1px solid #E5E5E0", borderRadius: 6, cursor: "pointer", fontSize: 12, color: "#555", fontFamily: "Georgia, serif" }}>Used one</button>
                        <button onClick={() => addToShoppingList(item.name)} title="Add to shopping list"
                          style={{ padding: "5px 10px", background: "transparent", border: "1px solid #E5E5E0", borderRadius: 6, cursor: "pointer", fontSize: 13, color: "#bbb" }}
                          onMouseEnter={(e) => { e.target.style.color = "#D97706"; e.target.style.borderColor = "#D97706"; }}
                          onMouseLeave={(e) => { e.target.style.color = "#bbb"; e.target.style.borderColor = "#E5E5E0"; }}
                        >üõí</button>
                        <button onClick={() => removeItem(item.id)}
                          style={{ padding: "5px 10px", background: "transparent", border: "1px solid #E5E5E0", borderRadius: 6, cursor: "pointer", fontSize: 13, color: "#ccc" }}
                          onMouseEnter={(e) => { e.target.style.color = "#ef4444"; e.target.style.borderColor = "#ef4444"; }}
                          onMouseLeave={(e) => { e.target.style.color = "#ccc"; e.target.style.borderColor = "#E5E5E0"; }}
                        >‚úï</button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {filteredItems.length === 0 && items.length > 0 && <div style={{ textAlign: "center", padding: "40px 20px", color: "#aaa", fontSize: 14 }}>No items match your search.</div>}
            {items.length === 0 && <div style={{ textAlign: "center", padding: "60px 20px", color: "#aaa", fontSize: 14 }}><div style={{ fontSize: 40, marginBottom: 12 }}>ü•´</div>Your pantry is empty. Start adding items above!</div>}
          </>
        )}

        {activeTab === "shopping" && (
          <>
            <div style={{ background: "#fff", border: "1px solid #E5E5E0", borderRadius: 8, padding: 24, marginBottom: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
              <div style={{ fontSize: 11, letterSpacing: 3, color: "#888", textTransform: "uppercase", marginBottom: 14 }}>Add to Shopping List</div>
              <div style={{ display: "flex", gap: 10, position: "relative" }}>
                <div style={{ flex: 1, position: "relative" }}>
                  <input value={newShopItem} onChange={handleShopNameChange} onKeyDown={(e) => e.key === "Enter" && addToShoppingList()} placeholder="e.g. olive oil, parmesan, eggs..." style={{ ...inputStyle, width: "100%" }} />
                  {shopSuggestions.length > 0 && (
                    <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid #E5E5E0", borderRadius: 6, zIndex: 10, boxShadow: "0 4px 12px rgba(0,0,0,0.1)", marginTop: 2 }}>
                      {shopSuggestions.map((s, i) => (
                        <div key={i} onClick={() => { setNewShopItem(s); setShopSuggestions([]); }}
                          style={{ padding: "9px 14px", cursor: "pointer", fontSize: 13, borderBottom: i < shopSuggestions.length - 1 ? "1px solid #F0F0EA" : "none" }}
                          onMouseEnter={(e) => e.target.style.background = "#F5F5F0"}
                          onMouseLeave={(e) => e.target.style.background = "transparent"}
                        >{s}</div>
                      ))}
                    </div>
                  )}
                </div>
                <button onClick={() => addToShoppingList()} style={{ padding: "10px 24px", background: "#1C1C1C", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13, fontFamily: "Georgia, serif" }}>+ Add</button>
              </div>
            </div>

            {shoppingList.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", color: "#aaa", fontSize: 14 }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>üõí</div>
                Your shopping list is empty.<br />
                <span style={{ fontSize: 12, marginTop: 6, display: "block" }}>Add items above, or click the cart icon next to any inventory item.</span>
              </div>
            ) : (
              <div style={{ background: "#fff", border: "1px solid #E5E5E0", borderRadius: 8, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                <div style={{ padding: "14px 20px", borderBottom: "1px solid #E5E5E0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ fontSize: 11, letterSpacing: 2, color: "#888", textTransform: "uppercase" }}>{shoppingList.filter(s => !s.checked).length} to get ¬∑ {shoppingList.filter(s => s.checked).length} checked off</div>
                  {shoppingList.some(s => s.checked) && <button onClick={clearCheckedShop} style={{ fontSize: 12, color: "#ef4444", background: "none", border: "none", cursor: "pointer", fontFamily: "Georgia, serif" }}>Clear checked</button>}
                </div>
                {shoppingList.map((shopItem, i) => (
                  <div key={shopItem.id} style={{ padding: "13px 20px", display: "flex", alignItems: "center", gap: 12, borderBottom: i < shoppingList.length - 1 ? "1px solid #F5F5F0" : "none", background: shopItem.checked ? "#FAFAF7" : "#fff", transition: "background 0.15s" }}>
                    <input type="checkbox" checked={shopItem.checked} onChange={() => toggleShopItem(shopItem)} style={{ width: 17, height: 17, cursor: "pointer", accentColor: "#D97706" }} />
                    <div style={{ flex: 1, fontSize: 14, textDecoration: shopItem.checked ? "line-through" : "none", color: shopItem.checked ? "#aaa" : "#1C1C1C", transition: "all 0.15s" }}>{shopItem.name}</div>
                    {shopItem.checked && (
                      <button onClick={() => moveToInventory(shopItem)} style={{ padding: "4px 12px", background: "#F0FDF4", border: "1px solid #86EFAC", borderRadius: 6, cursor: "pointer", fontSize: 12, color: "#16A34A", fontFamily: "Georgia, serif", whiteSpace: "nowrap" }}>Add to pantry</button>
                    )}
                    <button onClick={() => removeShopItem(shopItem.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "#ddd", fontSize: 18, padding: "0 2px", lineHeight: 1 }}
                      onMouseEnter={(e) => e.target.style.color = "#ef4444"}
                      onMouseLeave={(e) => e.target.style.color = "#ddd"}
                    >‚úï</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === "chef" && (
          <div style={{ background: "#fff", border: "1px solid #E5E5E0", borderRadius: 8, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
            <div style={{ background: "#1C1C1C", padding: "16px 24px", color: "#fff", display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 20 }}>üë®‚Äçüç≥</span>
              <div>
                <div style={{ fontSize: 14, fontWeight: "bold" }}>Kitchen Chef</div>
                <div style={{ fontSize: 11, color: "#888", letterSpacing: 1 }}>{items.length} items in your inventory</div>
              </div>
            </div>
            <div style={{ height: 420, overflowY: "auto", padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
              {chatMessages.length === 0 && (
                <div style={{ color: "#aaa", fontSize: 13, textAlign: "center", paddingTop: 40 }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>üí¨</div>
                  Ask me anything about your pantry!<br />
                  <span style={{ fontSize: 12, marginTop: 8, display: "block" }}>Try: "Easy 45-min cheesy protein meal?" or "What can I make tonight?"</span>
                </div>
              )}
              {chatMessages.map((msg, i) => (
                <div key={i} style={{ display: "flex", justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
                  <div style={{ maxWidth: "78%", padding: "12px 16px", borderRadius: 10, fontSize: 14, lineHeight: 1.6, background: msg.role === "user" ? "#1C1C1C" : "#F5F5F0", color: msg.role === "user" ? "#fff" : "#1C1C1C", borderBottomRightRadius: msg.role === "user" ? 2 : 10, borderBottomLeftRadius: msg.role === "assistant" ? 2 : 10, whiteSpace: "pre-wrap" }}>{msg.content}</div>
                </div>
              ))}
              {isLoading && <div style={{ display: "flex" }}><div style={{ background: "#F5F5F0", padding: "12px 16px", borderRadius: 10, borderBottomLeftRadius: 2, fontSize: 13, color: "#888" }}>Chef is thinking...</div></div>}
              <div ref={chatEndRef} />
            </div>
            <div style={{ borderTop: "1px solid #E5E5E0", padding: 16, display: "flex", gap: 10 }}>
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendChat()} placeholder="Ask about recipes, meals, what to cook..." style={{ ...inputStyle, flex: 1 }} />
              <button onClick={sendChat} disabled={isLoading || !chatInput.trim()} style={{ padding: "10px 22px", background: isLoading || !chatInput.trim() ? "#ccc" : "#D97706", color: "#fff", border: "none", borderRadius: 6, cursor: isLoading || !chatInput.trim() ? "not-allowed" : "pointer", fontSize: 13, fontFamily: "Georgia, serif", fontWeight: "bold", transition: "background 0.15s" }}>Send</button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}