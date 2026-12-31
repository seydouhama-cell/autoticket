<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Acheter un ticket WiFi 🇳🇪</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Tahoma,sans-serif;background:#f5f7fa;padding:20px}
.container{max-width:480px;margin:0 auto;background:white;border-radius:20px;padding:24px 20px;box-shadow:0 4px 20px rgba(0,0,0,.08)}
h1{font-size:24px;text-align:center;margin-bottom:8px}
.subtitle{text-align:center;color:#7f8c8d;font-size:14px;margin-bottom:24px}
.btn{display:block;width:100%;padding:14px;border:none;border-radius:12px;font-size:16px;font-weight:600;cursor:pointer;text-align:center;text-decoration:none}
.btn-primary{background:#e67e22;color:white}
.btn-success{background:#27ae60;color:white}
.btn-outline{background:transparent;color:#e67e22;border:2px solid #e67e22}
.btn-danger{background:#e74c3c;color:white}
.card{background:#f8f9fa;border-radius:14px;padding:16px;margin-bottom:12px;border:1px solid #e9ecef;cursor:pointer}
.card.selected{border-color:#27ae60;background:#f0fff4}
.card-title{font-weight:700;font-size:17px}
.card-price{font-size:20px;font-weight:700;color:#e67e22}
.card-sub{color:#7f8c8d;font-size:13px}
.alert{padding:12px 16px;border-radius:12px;margin-bottom:16px;font-size:14px}
.alert-error{background:#fadbd8;color:#922b21}
.alert-info{background:#d6eaf8;color:#1a5276}
.alert-success{background:#d5f5e3;color:#1a7a42}
.hidden{display:none}
#ticket-code{background:#1a1a2e;color:#27ae60;padding:20px;border-radius:14px;font-size:20px;font-family:monospace;text-align:center;letter-spacing:1px;margin:16px 0;word-break:break-all;line-height:1.6}
.footer{text-align:center;margin-top:20px;padding-top:16px;border-top:1px solid #e9ecef;font-size:13px;color:#7f8c8d}
.form-group{margin-bottom:16px}label{display:block;font-size:14px;font-weight:600;margin-bottom:4px}
input{width:100%;padding:12px 14px;border:2px solid #e0e4e8;border-radius:12px;font-size:16px}
.summary{background:#fef9f0;border:1px solid #f7dc6f;border-radius:12px;padding:12px;margin-bottom:16px;font-size:14px}
.airtel-box{background:#fdf2e9;border:2px solid #e67e22;border-radius:14px;padding:18px;text-align:center;margin-bottom:16px}
.airtel-amount{font-size:34px;font-weight:800;color:#d35400;margin:8px 0}
.airtel-number{font-size:26px;font-weight:800;letter-spacing:2px;margin:8px 0}
.airtel-warn{background:#fadbd8;color:#922b21;border-radius:10px;padding:10px;font-size:14px;font-weight:600;margin-top:12px}
.step-label{font-size:16px;font-weight:700;margin-top:6px}
</style>
</head>
<body>
<div class="container">
<h1>🛜 Ticket WiFi</h1>
<p class="subtitle" id="zone-subtitle">Achetez votre accès Internet en 1 minute</p>
<div id="alert"></div>
<div id="step-products">
<h2>📶 Choisissez votre forfait</h2><br>
<div id="products-list"><p>⏳ Chargement...</p></div>
<button class="btn btn-danger" id="refresh-btn" style="margin-top:12px">🔄 Réessayer</button>
</div>
<div id="step-payment" class="hidden">
<h2>💳 Paiement</h2><br>
<div class="summary" id="payment-summary"></div>
<div class="form-group"><label>Numéro de téléphone</label><input type="tel" id="customer-phone" placeholder="Ex: 96724257"></div>
<button class="btn" style="background:#e67e22;color:white;font-size:18px;padding:16px;margin-bottom:16px" onclick="initiateAirtel()">📱 Payer avec Airtel Money</button>
<button class="btn btn-outline" id="back-btn">← Retour</button>
</div>
<div id="step-airtel" class="hidden">
<h2>📱 Paiement Airtel Money</h2><br>
<div class="airtel-box">
<p class="step-label">Étape 1 : Copiez le numéro</p>
<div class="airtel-number" id="airtel-number">--------</div>
<button class="btn btn-primary" onclick="copyText(document.getElementById('airtel-number').textContent.trim(),'Numéro copié')">📋 Copier le numéro</button>
<br>
<p class="step-label">Étape 2 : Copiez le montant exact</p>
<div class="airtel-amount" id="airtel-amount">--- FCFA</div>
<button class="btn btn-primary" onclick="copyText(document.getElementById('airtel-amount').dataset.raw,'Montant copié')">📋 Copier le montant</button>
<div class="airtel-warn">⚠️ Ne changez pas le montant, même de 1 FCFA.<br>C'est ce montant exact qui reconnaît votre paiement.</div>
</div>
<p class="step-label" style="text-align:center">Étape 3 : Ouvrez Airtel Money et envoyez l'argent au numéro copié</p>
<br>
<a class="btn btn-success" href="tel:*436%23" style="font-size:18px;padding:16px">📞 Ouvrir Airtel Money (*436#)</a>
<br>
<p style="text-align:center;font-size:14px;color:#7f8c8d">Après l'envoi, revenez sur cette page.<br>Votre ticket arrivera automatiquement ici.</p>
<p id="airtel-waiting" style="text-align:center;padding:16px;font-weight:600">⏳ En attente de votre paiement...</p>
</div>
<div id="step-loading" class="hidden"><p id="loading-text" style="text-align:center;padding:30px">⏳ Confirmation du paiement...</p></div>
<div id="step-success" class="hidden" style="text-align:center"><h2>✅ Ticket reçu !</h2><div id="ticket-code">WIFI-XXXX</div><p style="font-size:13px;color:#7f8c8d;margin:10px 0">Paiement confirmé<br>Entrez ces identifiants dans la page WiFi</p><button class="btn btn-success" id="copy-btn" style="margin-bottom:10px">📋 Copier le code</button><button class="btn btn-success" id="reset-btn">🔁 Nouvel achat</button></div>
<div class="footer"><p>🔒 Paiement sécurisé - Airtel Money</p></div>
</div>
<script>
const API_URL='https://autoticket-backend-ktsj.onrender.com/api';
const params=new URLSearchParams(window.location.search);
const ZONE_ID=params.get('zone')||params.get('zoneId')||'';
let USER_ID=params.get('user')||params.get('userId')||'';
const RETURN_ORDER_ID=params.get('orderId')||params.get('order_id')||'';
let selectedProductId=null;
let selectedProduct=null;
let zoneInfo=null;
let isPaying=false;
let lastTicketCode='';

function showMessage(m,t){const a=document.getElementById('alert');a.className='alert alert-'+t;a.textContent=m;setTimeout(()=>{a.innerHTML='';a.className='';},8000)}
function copyText(txt,msg){
  if(!txt){alert('Rien à copier');return;}
  navigator.clipboard.writeText(txt).then(()=>alert('✅ '+msg+' : '+txt)).catch(()=>alert(txt));
}
function normalizePhone(raw){
  let p = String(raw||'').replace(/[\s\-\(\)]/g,'');
  if(p.startsWith('+227')) return p;
  if(p.startsWith('227') && p.length===11) return '+'+p;
  if(p.length===8) return '+227'+p;
  return p;
}
async function apiCall(endpoint,method,data){
  const o={method:method||'GET',headers:{'Content-Type':'application/json'}};
  if(data) o.body=JSON.stringify(data);
  console.log('📡',API_URL+endpoint);
  const r=await fetch(API_URL+endpoint,o);
  const text=await r.text();
  let json={};
  try{ json=JSON.parse(text); }catch(e){ json={message:text}; }
  if(!r.ok) throw new Error(json.message || ('Erreur '+r.status));
  return json;
}

async function loadZoneInfo(){
  if(!ZONE_ID) return false;
  const tries = [`/zones/${ZONE_ID}`, `/mikrotik/zone/${ZONE_ID}`];
  for(const ep of tries){
    try{
      const res = await apiCall(ep,'GET');
      let z = res.zone || res.data || res;
      if(Array.isArray(z)) z = z.find(x => String(x._id) === String(ZONE_ID)) || z[0];
      if(Array.isArray(res)) z = res.find(x => String(x._id) === String(ZONE_ID)) || res[0];
      if(z && (z._id || z.nom || z.name)){
        zoneInfo = z;
        USER_ID = z.userId || z.ownerId || z.owner || z.sellerId || (z.user && z.user._id) || USER_ID;
        if (typeof USER_ID === 'object' && USER_ID && USER_ID._id) USER_ID = USER_ID._id;
        USER_ID = String(USER_ID || '');
        const zoneName = z.nom || z.name || '';
        if(zoneName) document.getElementById('zone-subtitle').textContent = 'Zone : ' + zoneName + ' • Achetez votre accès en 1 minute';
        console.log('✅ Zone trouvée via', ep, 'vendeur=', USER_ID);
        return true;
      }
    }catch(e){ console.log('❌ Essai', ep, e.message); }
  }
  return false;
}

async function loadProducts(){
  const c=document.getElementById('products-list');
  c.innerHTML='<p>⏳ Chargement...</p>';
  const savedOrder = localStorage.getItem('autoticket_orderId');
  if(RETURN_ORDER_ID){ checkReturnOrder(RETURN_ORDER_ID); return; }
  if(savedOrder && !ZONE_ID){
    checkReturnOrder(savedOrder);
    return;
  }
  if(!ZONE_ID){c.innerHTML='<div class="alert alert-info">📭 Lien invalide, pas de zone. Scannez le nouveau QR depuis le dashboard.</div>';return;}
  const ok = await loadZoneInfo();
  if(!ok || !USER_ID){
    c.innerHTML='<div class="alert alert-error">❌ Zone introuvable. Scanne le nouveau QR depuis le dashboard.</div>';
    return;
  }
  try{
    let products = [];
    try{
      const res = await apiCall(`/products/by-zone/${ZONE_ID}`,'GET');
      products = Array.isArray(res)?res:(res.forfaits||res.products||res.data||[]);
    }catch(e){ console.log('by-zone échoué, on essaie par vendeur', e.message); }
    if(!products || products.length===0){
      if(USER_ID){
        try{
          const res2 = await apiCall(`/products/${USER_ID}`,'GET');
          products = Array.isArray(res2)?res2:(res2.products||res2.data||[]);
        }catch(e){ console.log('products par vendeur échoué', e.message); }
      }
    }
    if(!products||products.length===0){
      c.innerHTML=`<div class="alert alert-info">📭 Aucun forfait disponible.<br><small>Zone: ${ZONE_ID}</small></div>`; return;
    }
    c.innerHTML='';
    products.forEach(p=>{
      const dur=p.duration||p.duree||(p.durationHours?p.durationHours+'h':(p.durationMinutes?p.durationMinutes+'min':''));
      const div=document.createElement('div'); div.className='card';
      const title=document.createElement('div'); title.className='card-title'; title.textContent=p.name||p.nom||'Forfait';
      const price=document.createElement('div'); price.className='card-price'; price.textContent=Number(p.price||p.prix||0).toLocaleString()+' FCFA';
      const sub=document.createElement('div'); sub.className='card-sub'; sub.textContent='⏱ Durée : '+dur;
      const btn=document.createElement('button'); btn.className='btn btn-primary'; btn.style.marginTop='10px'; btn.textContent='Sélectionner';
      div.appendChild(title); div.appendChild(price); div.appendChild(sub); div.appendChild(btn);
      div.onclick=()=>{
        selectedProductId=p._id||p.id; selectedProduct=p;
        document.querySelectorAll('.card').forEach(el=>el.classList.remove('selected')); div.classList.add('selected');
        document.getElementById('payment-summary').innerHTML = `<strong>${p.name||p.nom||'Forfait'}</strong> — <strong>${Number(p.price||p.prix||0).toLocaleString()} FCFA</strong><br><small>Durée : ${dur} • Zone : ${(zoneInfo && (zoneInfo.nom||zoneInfo.name)) || ZONE_ID}</small>`;
        document.getElementById('step-products').classList.add('hidden'); document.getElementById('step-payment').classList.remove('hidden');
      };
      c.appendChild(div);
    });
  }catch(e){
    c.innerHTML=`<div class="alert alert-error">❌ Impossible de charger les forfaits.<br><small>${e.message}</small></div>`;
  }
}

async function pollOrder(orderId,label){
  label = label || 'PMAfrik';
  const isAirtel = label === 'Airtel Money';
  if(!isAirtel){
    document.getElementById('step-products').classList.add('hidden');
    document.getElementById('step-payment').classList.add('hidden');
    document.getElementById('step-loading').classList.remove('hidden');
    document.getElementById('loading-text').textContent='⏳ Vérification du paiement '+label+'... Ne ferme pas la page.';
  }
  for(let i=0;i<72;i++){
    await new Promise(r=>setTimeout(r,5000));
    try{
      const r=await apiCall(`/payment/status/${orderId}`,'GET');
      const status=(r.status||'').toString().toLowerCase();
      console.log('Statut:',status,r);
      if(status==='paid'||status==='success'||status==='completed'){
        const ticket=r.ticket||r.data?.ticket||null;
        const code=ticket?.code||r.code||r.ticketCode||'';
        if(!code) throw new Error('Paiement réussi mais ticket introuvable');
        lastTicketCode = code;
        let html = '';
        if(ticket && ticket.username && ticket.password){
          html = 'Utilisateur : <b>'+ticket.username+'</b><br>Mot de passe : <b>'+ticket.password+'</b><br><small style="color:#aaa;font-size:12px">Code complet : '+code+'</small>';
        } else if(/^[A-Za-z]{4}[0-9]{4}$/.test(code)){
          const username = code.substring(0,4);
          const password = code.substring(4,8);
          html = 'Utilisateur : <b>'+username+'</b><br>Mot de passe : <b>'+password+'</b><br><small style="color:#aaa;font-size:12px">Code complet : '+code+'</small>';
        } else {
          html = 'Code : <b>'+code+'</b><br><small style="color:#aaa;font-size:12px">Entrez ce code dans la page WiFi</small>';
        }
        document.getElementById('step-loading').classList.add('hidden');
        document.getElementById('step-airtel').classList.add('hidden');
        document.getElementById('step-success').classList.remove('hidden');
        document.getElementById('ticket-code').innerHTML = html;
        localStorage.removeItem('autoticket_orderId');
        return;
      }
      if(status==='failed'||status==='cancelled'){
        throw new Error('Paiement échoué ou annulé');
      }
      if(isAirtel){
        document.getElementById('airtel-waiting').textContent='⏳ En attente de votre paiement... ('+(i+1)+')';
      } else {
        document.getElementById('loading-text').textContent='⏳ En attente de confirmation '+label+'... ('+(i+1)+'/72)';
      }
    }catch(e){
      if(e.message.includes('Paiement')) throw e;
      console.log('Poll erreur',e.message);
    }
  }
  throw new Error('Paiement toujours en attente. Vérifie ton téléphone.');
}

async function checkReturnOrder(orderId){
  document.getElementById('step-products').classList.add('hidden');
  document.getElementById('step-loading').classList.remove('hidden');
  try{ await pollOrder(orderId); }
  catch(e){ showMessage('❌ '+e.message,'error'); document.getElementById('step-loading').classList.add('hidden'); document.getElementById('step-products').classList.remove('hidden'); loadProducts(); }
}

async function initiateAirtel(){
  if(isPaying) return;
  const rawPhone=document.getElementById('customer-phone').value.trim();
  const phone=normalizePhone(rawPhone);
  if(!phone||phone.length<11){showMessage('Numéro invalide. Ex: 96724257','error');return;}
  if(!selectedProductId){showMessage('Sélectionnez un forfait','error');return;}
  if(!USER_ID) await loadZoneInfo();
  if(!USER_ID){ showMessage('❌ Zone invalide : vendeur introuvable. Scanne le nouveau QR.','error'); return; }
  isPaying=true;
  document.getElementById('step-payment').classList.add('hidden');
  document.getElementById('step-loading').classList.remove('hidden');
  document.getElementById('loading-text').textContent='⏳ Préparation du paiement Airtel Money...';
  try{
    const res=await apiCall('/payment/airtel/initiate','POST',{userId:USER_ID,zoneId:ZONE_ID,productId:selectedProductId,customerPhone:phone});
    if(res.success===false) throw new Error(res.message||'Paiement non créé');
    if(!res.orderId) throw new Error('Paiement créé mais sans orderId');
    document.getElementById('airtel-amount').textContent = Number(res.amountToPay).toLocaleString()+' FCFA';
    document.getElementById('airtel-amount').dataset.raw = String(res.amountToPay);
    document.getElementById('airtel-number').textContent = res.receiverNumber;
    document.getElementById('step-loading').classList.add('hidden');
    document.getElementById('step-airtel').classList.remove('hidden');
    await pollOrder(res.orderId,'Airtel Money');
  }catch(e){
    showMessage('❌ '+e.message,'error');
    document.getElementById('step-loading').classList.add('hidden');
    document.getElementById('step-airtel').classList.add('hidden');
    document.getElementById('step-payment').classList.remove('hidden');
  } finally { isPaying=false; }
}

async function initiatePayment(type){
  if(isPaying) return;
  const rawPhone=document.getElementById('customer-phone').value.trim();
  const phone=normalizePhone(rawPhone);
  if(!phone||phone.length<11){showMessage('Numéro invalide. Ex: 96724257','error');return;}
  if(!selectedProductId){showMessage('Sélectionnez un forfait','error');return;}
  if(!USER_ID) await loadZoneInfo();
  if(!USER_ID){ showMessage('❌ Zone invalide : vendeur introuvable. Scanne le nouveau QR.','error'); return; }
  isPaying=true;
  document.getElementById('step-payment').classList.add('hidden');
  document.getElementById('step-loading').classList.remove('hidden');
  document.getElementById('loading-text').textContent='⏳ Création du paiement PMAfrik...';
  try{
    const payload={userId:USER_ID,zoneId:ZONE_ID,productId:selectedProductId,forfaitId:selectedProductId,customerPhone:phone,method:type,paymentType:type};
    const res=await apiCall('/payment/initiate','POST',payload);
    if(res.success===false) throw new Error(res.message||'Paiement non créé');
    const orderId=res.orderId||res.data?.orderId;
    const paymentUrl=res.paymentUrl||res.url||res.data?.paymentUrl;
    if(!orderId) throw new Error('Paiement créé mais sans orderId');
    if(paymentUrl){
      localStorage.setItem('autoticket_orderId', orderId);
      window.location.href = paymentUrl;
      return;
    }
    await pollOrder(orderId);
  }catch(e){
    showMessage('❌ '+e.message,'error');
    document.getElementById('step-loading').classList.add('hidden');
    document.getElementById('step-payment').classList.remove('hidden');
  } finally { isPaying=false; }
}

document.getElementById('back-btn').onclick=()=>{document.getElementById('step-payment').classList.add('hidden');document.getElementById('step-products').classList.remove('hidden');};
document.getElementById('reset-btn').onclick=()=>{document.getElementById('step-success').classList.add('hidden');document.getElementById('step-products').classList.remove('hidden');selectedProductId=null;selectedProduct=null;loadProducts();};
document.getElementById('copy-btn').onclick=()=>{ if(!lastTicketCode){alert('Aucun code à copier');return;} navigator.clipboard.writeText(lastTicketCode).then(()=>alert('✅ Code copié : '+lastTicketCode)); };
document.getElementById('refresh-btn').onclick=loadProducts;
loadProducts();
</script>
</body>
</html>