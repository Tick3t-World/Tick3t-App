import { TICK3T_API_URL } from '@/constants/api';
import CheckoutRecovery from '@/components/CheckoutRecovery';
import RetailCheckoutStatus from '@/components/RetailCheckoutStatus';
import { durableCheckoutKey } from '@/components/retailCheckoutKey';
import RetailOrderHistory from '@/components/RetailOrderHistory';
import RetailVoucherWallet from '@/components/RetailVoucherWallet';
import {Image as BrandedImage} from 'react-native';
import RetailPresentation from '@/components/RetailPresentation';
import RetailPaymentRequests from '@/components/RetailPaymentRequests';
import MultiStoreGift from '@/components/MultiStoreGift';
import RetailGiftCatalogue from '@/components/RetailGiftCatalogue';
import React, { useState, useRef } from 'react';
import VoucherPreview from '@/components/VoucherPreview';
import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { authenticatedRequest, useAuth } from '@/context/AuthContext';
type Gift = { deliveryAt?: string | null; brandedProductSnapshot?:{title:string;terms:string;brandColor:string;accentColor:string;logoUrl:string|null;backgroundUrl:string|null}|null; scope?:string; merchantRestrictions?:{merchant:{id:string;displayName:string;status:string}}[]; id:string; currency:string; originalMinor:number; balanceMinor?:number; design:string; recipientEmail?: string; claimed?: boolean; notificationSubmittedAt?: string | null; notificationFailedAt?: string | null; expiresAt?:string|null; revokedAt?:string|null; entries?:{id:string;deltaMinor:number;kind:string;createdAt:string}[] };
const money=(minor:number,currency:string)=>currency+' '+(minor/100).toFixed(2);
const giftApi=<T,>(path:string,body?:object)=>customFetch<T>(TICK3T_API_URL + '/gifts'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';

const designs = [{name:'Signature',color:'#3730A3'},{name:'Celebrate',color:'#9D174D'},{name:'Night out',color:'#115E59'}];
export default function GiftCardsScreen() {
  const {colors:C}=useTheme();
  const router=useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [tab,setTab]=useState(section === 'wallet' || section === 'redeem' || section === 'retail' || section === 'multi-store' ? section : 'gift');
  const {user,isLoading,isAuthenticated:authenticated}=useAuth();
  const wallet=useQuery({queryKey:['gift-wallet',user?.id],queryFn:()=>giftApi<{received:Gift[];sent:Gift[]}>('/wallet'),enabled:authenticated&&tab==='wallet',retry:false,gcTime:0});
  const unclaimed=useQuery({queryKey:['gift-unclaimed',user?.id],queryFn:()=>giftApi<{gifts:Gift[]}>('/unclaimed'),enabled:authenticated&&tab==='wallet',retry:false,gcTime:0});
  const [design,setDesign]=useState(0);
  const [scope,setScope]=useState('universal');
  const [target,setTarget]=useState("");
  const catalogue=useQuery({queryKey:["gift-catalogue",user?.id],queryFn:()=>giftApi<{events:{id:string;title:string;startsAt:string;organizer:{id:string;businessName:string|null}}[];organizers:{id:string;businessName:string|null}[];restrictedPurchasesAvailable:boolean}>("/catalogue"),enabled:authenticated&&tab==="gift"&&scope!=="universal",retry:false,gcTime:0});
  const options=scope==="event"?(catalogue.data?.events??[]).map(e=>({id:e.id,name:e.title+" · "+new Date(e.startsAt).toLocaleDateString()})):(catalogue.data?.organizers??[]).map(o=>({id:o.id,name:o.businessName||"Unnamed organizer"}));
  const selectedTarget=options.find(o=>o.id===target);

  const [amount,setAmount]=useState('25');
  const [recipient,setRecipient]=useState('');
  const [message,setMessage]=useState('');
  const [scheduled, setScheduled] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState('');
  const delivery = new Date(deliveryDate.replace(' ', 'T'));
  const localDelivery = Number.isFinite(delivery.getTime())
    ? new Date(delivery.getTime() - delivery.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', ' ')
    : '';
  const deliveryValid = !scheduled || (deliveryDate === localDelivery &&
    delivery.getTime() >= Date.now() + 60_000 && delivery.getTime() <= Date.now() + 365 * 86_400_000);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [notifyBusy,setNotifyBusy]=useState(false);
  const [notifyFeedback,setNotifyFeedback]=useState<{owner:string;text:string}|null>(null);
  async function resendGift(id:string){
    if(!user||notifyBusy)return;
    setNotifyBusy(true);setNotifyFeedback(null);
    try{
      const result=await giftApi<{status:string}>("/notify",{giftId:id});
      if(result.status!=="submitted")throw new Error("Not submitted");
      setNotifyFeedback({owner:user.id,text:"Notification submitted to the email service. Delivery is not confirmed."});
    }catch{setNotifyFeedback({owner:user.id,text:"Could not resend notification. The gift may already be claimed, or the resend limit reached."});}
    finally{setNotifyBusy(false);await wallet.refetch();}
  }

  const [feedback,setFeedback]=useState<{userId:string;text:string}|null>(null);
  const lock=useRef(false);
  const current=useRef(user?.id); current.current=user?.id;
  async function claim(giftId?:string) {
    if(!authenticated||!user||lock.current||(!giftId&&(code.trim().length<16||code.trim().length>128)))return;
    const id=user.id;lock.current=true;setBusy(true);setFeedback(null);
    try {
      const result=await giftApi<{status:string}>(giftId?'/recover':'/claim',giftId?{giftId}:{code:code.trim()});
      if(result.status!=='claimed')throw new Error('Not confirmed');
      if(current.current!==id)return;
      setCode('');setFeedback({userId:id,text:'Gift claimed. View it in your wallet.'});setTab('wallet');
      await Promise.all([wallet.refetch(),unclaimed.refetch()]);
    } catch {if(current.current===id)setFeedback({userId:id,text:'Could not claim gift. Check the code, verify your email or retry.'});}
    finally {lock.current=false;setBusy(false);}
  }
  const [review,setReview]=useState(false);
  const [quote, setQuote] = useState<{key:string;value:number;available:boolean}|null>(null);
  const [quoteError,setQuoteError]=useState<string|null>(null);
  const [quoteBusy,setQuoteBusy]=useState(false);
  const [payment, setPayment] = useState<{ userId: string; id: string }>();
  const [paymentError, setPaymentError] = useState<{ userId: string; message: string }>();
  const paymentLock = useRef(false);
  const purchase = () => ({
    amountMinor: Math.round(Number(amount) * 100), currency: 'USD', recipientEmail: recipient.trim(),
    design: designs[design].name, message, scope,
    ...(scheduled && { deliveryAt: delivery.toISOString() }),
    ...(scope !== 'universal' && { targetId: target }),
  });
  const quoteKey=JSON.stringify([user?.id,amount,recipient,design,message,scope,target,scheduled,deliveryDate]);
  async function requestQuote() {
    if(quoteBusy || !authenticated || !valid || !emailValid || !deliveryValid || (scope!=="universal"&&!selectedTarget))return;
    setQuoteBusy(true);setQuoteError(null);setQuote(null);
    try {
      const result = await giftApi<{ giftValueMinor: number; paymentAvailable: boolean }>('/quote', purchase());
      setQuote({key:quoteKey,value:result.giftValueMinor,available:result.paymentAvailable});
    } catch {setQuoteError(quoteKey);}
    finally {setQuoteBusy(false);}
  }

  async function preparePayment() {
    if (!user || paymentLock.current || quote?.key !== quoteKey || !quote.available || !deliveryValid) return;
    const userId = user.id;
    const details = purchase();
    paymentLock.current = true;
    setQuoteBusy(true);
    setPaymentError(undefined);
    try {
      const key = await durableCheckoutKey(userId, 'tick3t-gift');
      const order = await authenticatedRequest<{ paymentId: string }>('/gifts/retail-checkout/prepare', { kind: 'tick3t', key, purchase: details });
      if (current.current === userId) setPayment({ userId, id: order.paymentId });
    } catch (error) {
      if (current.current === userId) setPaymentError({
        userId, message: error instanceof Error ? error.message : 'Could not prepare payment.',
      });
    } finally {
      paymentLock.current = false;
      setQuoteBusy(false);
    }
  }

  const [walletView,setWalletView]=useState('received');
  const emailValid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim());
  const valid=/^\d+(\.\d{1,2})?$/.test(amount)&&Number(amount) >= 1 && Number(amount) <= 1000 &&Number.isFinite(Number(amount));
  const field=[styles.field,{backgroundColor:C.background,borderColor:C.border,color:C.text}];
  const panel=[styles.panel,{backgroundColor:C.card,borderColor:C.border}];
  const now = Date.now();
  const label={color:C.text,fontWeight:'600' as const};
  const muted={color:C.textSecondary,lineHeight:21};
  const chip=(name:string,selected:boolean,onPress:()=>void)=><Pressable key={name} accessibilityRole="button" accessibilityState={{selected}} onPress={onPress} style={[styles.chip,{borderColor:selected?C.primary:C.border,backgroundColor:selected?C.primary+'18':C.card}]}><Text style={{color:selected?C.primary:C.text,fontWeight:'700'}}>{name}</Text></Pressable>;
  return <SafeAreaView style={{flex:1,backgroundColor:C.background}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')} style={{alignSelf:'flex-start',padding:8}}><Ionicons name="arrow-back" size={24} color={C.text}/></Pressable>
      <Text style={{color:C.primary,fontWeight:'700',letterSpacing:2,fontSize:12}}>TICK3T GIFTING</Text>
      <Text style={[styles.title,{color:C.text}]}>Give an experience.</Text>
      <Text style={muted}>Personalise a digital gift card, manage your gifts or redeem a voucher.</Text>
      <View style={styles.row}>{chip('Shop stores',tab==='retail',()=>setTab('retail'))}{chip('Multi-store gift',tab==='multi-store',()=>setTab('multi-store'))}{chip('Send a gift',tab==='gift',()=>setTab('gift'))}{chip('My gift cards',tab==='wallet',()=>setTab('wallet'))}{chip('Redeem',tab==='redeem',()=>setTab('redeem'))}</View>
      {tab==='retail'&&<RetailGiftCatalogue/>}
      {tab==='wallet'&&<RetailPaymentRequests/>}
      {tab==='wallet'&&<RetailVoucherWallet/>}
{tab==='wallet'&&<RetailOrderHistory/>}
      {tab==='multi-store'&&<MultiStoreGift/>}
      {tab==='gift'&&<>
        <View style={[styles.preview,{backgroundColor:designs[design].color}]}>
          <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:'#fff',fontSize:25,fontWeight:'900'}}>Tick3t</Text><Ionicons name="gift-outline" size={30} color="#fff"/></View>
          <View><Text style={{color:'#fff'}}>{scope==='event'?'Event gift':scope==='organizer'?'Organizer gift card':'Digital gift card'} · Preview</Text>{scope!=="universal"&&selectedTarget&&<Text style={{color:"#fff"}} numberOfLines={2}>{selectedTarget.name}</Text>}<Text style={{color:'#fff',fontSize:38,fontWeight:'900'}}>{valid?'$'+Number(amount).toFixed(2):'—'}</Text><Text numberOfLines={2} style={{color:'#fff'}}>{recipient||'For someone special'}</Text></View>
        </View>
        <View style={styles.row}>{designs.map((d,i)=>chip(d.name,i===design,()=>setDesign(i)))}</View>
        <View style={panel}>
          <Text style={[styles.heading,{color:C.text}]}>Make it personal</Text>
          <Text style={label}>Gift type</Text>
          <View style={styles.row}>{[{id:'universal',name:'Tick3t gift card'},{id:'organizer',name:'Organizer gift card'},{id:'event',name:'Gift an event'}].map(t=>chip(t.name,scope===t.id,()=>{setScope(t.id);setTarget('');}))}</View>
          {scope!=='universal'&&<View style={{gap:8}}>{!authenticated?<Text style={muted}>Sign in with your central account to browse gifts.</Text>:catalogue.isPending?<Text style={muted}>Loading catalogue…</Text>:catalogue.isError?chip('Retry catalogue',false,()=>void catalogue.refetch()):options.length?<><Text style={label}>Choose {scope==='event'?'an event':'an organizer'}</Text>{options.map(o=><Pressable key={o.id} accessibilityRole="button" accessibilityState={{selected:target===o.id}} onPress={()=>setTarget(o.id)} style={[styles.chip,{borderColor:target===o.id?C.primary:C.border}]}><Text style={label}>{o.name}</Text></Pressable>)}</>:<Text style={muted}>No upcoming options found.</Text>}<Text style={muted}>The recipient can use the gift for the selected event or organizer.</Text></View>}
          <Text style={label}>Amount (USD)</Text><Text style={muted}>Choose an amount from $1 to $1,000.</Text>
          <View style={styles.row}>{[10,25,50,100].map(n=>chip('$'+n,amount===String(n),()=>setAmount(String(n))))}</View>
          <TextInput accessibilityLabel="Amount in USD" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={field}/>
          <Text style={label}>Recipient email</Text>
          <TextInput accessibilityLabel="Recipient email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} value={recipient} onChangeText={setRecipient} style={field}/>
          <Text style={label}>Personal message (optional)</Text>
          <TextInput accessibilityLabel="Personal message" multiline maxLength={240} value={message} onChangeText={setMessage} style={[...field,{minHeight:90,textAlignVertical:'top'}]}/>
          <Text style={muted}>{message.length}/240</Text>
          <Text style={label}>Delivery preference</Text>
          <View style={styles.row}>
            {chip('Send now', !scheduled, () => setScheduled(false))}
            {chip('Schedule delivery', scheduled, () => setScheduled(true))}
          </View>
          {scheduled && <>
            <Text style={label}>Delivery date and time ({Intl.DateTimeFormat().resolvedOptions().timeZone})</Text>
            <TextInput accessibilityLabel="Delivery date and time" placeholder="YYYY-MM-DD HH:mm" maxLength={16}
              value={deliveryDate} onChangeText={setDeliveryDate} style={field}/>
            <Text style={muted}>Choose a delivery time between one minute and one year from now.</Text>
          </>}
          <Pressable accessibilityRole="button" accessibilityState={{disabled:!valid||!emailValid||!deliveryValid||(scope!=='universal'&&!selectedTarget)}} disabled={!valid||!emailValid||!deliveryValid||(scope!=='universal'&&!selectedTarget)} onPress={()=>setReview(true)} style={[styles.action,{backgroundColor:valid&&emailValid&&deliveryValid&&(scope==='universal'||!!selectedTarget)?C.primary:C.surface}]}><Text style={{color:valid&&emailValid&&deliveryValid&&(scope==='universal'||!!selectedTarget)?'#fff':C.textSecondary,fontWeight:'700'}}>Review gift</Text></Pressable>
          {review&&valid&&emailValid&&deliveryValid&&(scope==='universal'||!!selectedTarget)&&<View style={panel}><Text style={[styles.heading,{color:C.text}]}>Review your gift</Text>{scheduled && <Text style={label}>Delivery: {delivery.toLocaleString()}</Text>}<Text style={label}>Gift value: USD {Number(amount).toFixed(2)}</Text><Text style={label}>Design: {designs[design].name}</Text>{scope!=="universal"&&selectedTarget&&<Text style={label}>Gift restriction: {selectedTarget.name}</Text>}<Text style={label}>Recipient: {recipient.trim()}</Text>{!!message&&<Text style={muted}>{message}</Text>}<Text style={muted}>Final charges and payment methods require server confirmation.</Text>{authenticated?<Pressable disabled={quoteBusy} accessibilityRole="button" onPress={()=>void requestQuote()} style={[styles.action,{backgroundColor:C.surface}]}><Text style={label}>{quoteBusy?'Checking…':'Validate gift with Tick3t'}</Text></Pressable>:<Text style={muted}>Sign in with your central Tick3t account to validate gift.</Text>}{quote?.key===quoteKey&&<Text style={muted}>Gift value: USD {(quote.value/100).toFixed(2)}. {quote.available?'Smile&Pay sandbox is available.':'Payment is currently unavailable.'}</Text>}{quoteError===quoteKey&&<Text style={muted}>Could not validate gift. Check the amount and try again.</Text>}{quote?.key===quoteKey && quote.available && payment?.userId !== user?.id &&
            <Pressable accessibilityRole="button" disabled={quoteBusy} onPress={() => void preparePayment()} style={[styles.action,{backgroundColor:C.surface}]}>
              <Text style={label}>Prepare Smile&Pay sandbox checkout</Text>
            </Pressable>}
          {paymentError?.userId === user?.id && paymentError && <Text accessibilityLiveRegion="polite" style={muted}>{paymentError.message}</Text>}{chip('Close review',false,()=>setReview(false))}</View>}
          {user && <CheckoutRecovery key={user.id} userId={user.id} scope="tick3t-gift"
            onRecovered={id => setPayment({ userId: user.id, id })}
            onReset={() => { setPayment(undefined); setPaymentError(undefined); setQuote(null); }}/>}
          {user && payment?.userId === user.id &&
            <RetailCheckoutStatus key={payment.id} userId={user.id} paymentId={payment.id}/>}
        </View>
      </>}
      {tab==='wallet'&&<View style={panel}><Ionicons name="wallet-outline" size={32} color={C.primary}/><Text style={[styles.heading,{color:C.text}]}>Your gift card wallet</Text><View style={styles.row}>{[{id:'received',name:'Received'},{id:'sent',name:'Sent'},{id:'history',name:'Activity'}].map(v=>chip(v.name,walletView===v.id,()=>setWalletView(v.id)))}</View><View style={panel}><Text style={label}>{walletView==='received'?'Available balances':walletView==='sent'?'Gifts you have sent':'Transaction history'}</Text>{isLoading?<Text style={muted}>Checking session…</Text>:!authenticated?<Text style={muted}>Sign in with your central Tick3t account to view gifts.</Text>:wallet.isPending?<Text style={muted}>Loading gifts…</Text>:wallet.isError?chip('Retry wallet',false,()=>void wallet.refetch()):wallet.data&&<>
      {walletView==='history'?wallet.data.received.flatMap(g=>(g.entries??[]).map(e=>({...e,currency:g.currency}))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(e=><View key={e.id} style={panel}><Text style={label}>{e.kind} · {money(e.deltaMinor,e.currency)}</Text><Text style={muted}>{new Date(e.createdAt).toLocaleDateString()}</Text></View>):(walletView==='received'?wallet.data.received:wallet.data.sent).map(g=><View key={g.id} style={panel}><Text style={label}>{g.design} · {money(g.balanceMinor??g.originalMinor,g.currency)}</Text>{g.brandedProductSnapshot&&<View style={{padding:16,borderRadius:12,overflow:'hidden',backgroundColor:g.brandedProductSnapshot.brandColor,gap:8}}>{g.brandedProductSnapshot.backgroundUrl&&<BrandedImage source={{uri:g.brandedProductSnapshot.backgroundUrl}} style={{position:'absolute',width:'100%',height:'100%',opacity:0.2}} resizeMode="cover"/>}{g.brandedProductSnapshot.logoUrl&&<BrandedImage source={{uri:g.brandedProductSnapshot.logoUrl}} style={{width:48,height:48}} resizeMode="contain"/>}<Text style={{color:g.brandedProductSnapshot.accentColor,fontWeight:'700'}}>{g.brandedProductSnapshot.title}</Text><Text style={{color:g.brandedProductSnapshot.accentColor}}>Original terms: {g.brandedProductSnapshot.terms}</Text></View>}{g.scope==="multi_store"&&<View style={{gap:4}}><Text style={label}>Selected stores</Text>{g.merchantRestrictions?.length?g.merchantRestrictions.map(({merchant})=><Text key={merchant.id} style={muted}>{merchant.displayName}{merchant.status!=="verified"?" · Currently unavailable":""}</Text>):<Text style={muted}>Store restrictions unavailable</Text>}</View>}{walletView==="received"&&g.scope==="multi_store"&&(g.balanceMinor??0)>0&&!g.revokedAt&&(!g.expiresAt||new Date(g.expiresAt)>new Date())&&<RetailPresentation key={g.id} giftId={g.id}/>} {!!g.recipientEmail&&<Text style={muted}>{g.recipientEmail}</Text>}{walletView==="sent"&&<Text style={label}>{g.claimed===true?"Claimed":g.claimed===false?(g.deliveryAt&&Date.parse(g.deliveryAt)>now?"Scheduled for "+new Date(g.deliveryAt).toLocaleString():"Awaiting claim"):"Claim status unavailable"}</Text>}{walletView==="sent"&&<Text style={muted}>{g.notificationFailedAt&&(!g.notificationSubmittedAt||new Date(g.notificationFailedAt)>=new Date(g.notificationSubmittedAt))?"Notification submission failed":g.notificationSubmittedAt?"Notification submitted · delivery not confirmed":"Notification status unavailable"}</Text>}{walletView==="sent"&&g.claimed===false&&(!g.deliveryAt||Date.parse(g.deliveryAt)<=now)&&!g.revokedAt&&(!g.expiresAt||new Date(g.expiresAt)>new Date())&&<Pressable accessibilityRole="button" disabled={notifyBusy} onPress={()=>void resendGift(g.id)}><Text style={{color:C.primary,fontWeight:"700"}}>Resend notification</Text></Pressable>}<Text style={muted}>{g.revokedAt?'Revoked':g.expiresAt&&new Date(g.expiresAt)<=new Date()?'Expired':g.expiresAt?'Valid until '+new Date(g.expiresAt).toLocaleDateString():'No expiry recorded'}</Text></View>)}
      {(walletView==='history'?wallet.data.received.every(g=>!g.entries?.length):(walletView==='received'?wallet.data.received:wallet.data.sent).length===0)&&<Text style={muted}>No records to display.</Text>}
      </>}
      {authenticated&&walletView==='received'&&<><Text style={label}>Unclaimed gifts</Text>{unclaimed.isPending?<Text style={muted}>Loading…</Text>:unclaimed.isError?chip('Retry unclaimed gifts',false,()=>void unclaimed.refetch()):unclaimed.data?.gifts.length?unclaimed.data.gifts.map(g=><View key={g.id} style={panel}><Text style={label}>{g.design} · {money(g.originalMinor,g.currency)}</Text>{g.brandedProductSnapshot&&<View style={{padding:16,borderRadius:12,overflow:'hidden',backgroundColor:g.brandedProductSnapshot.brandColor,gap:8}}>{g.brandedProductSnapshot.backgroundUrl&&<BrandedImage source={{uri:g.brandedProductSnapshot.backgroundUrl}} style={{position:'absolute',width:'100%',height:'100%',opacity:0.2}} resizeMode="cover"/>}{g.brandedProductSnapshot.logoUrl&&<BrandedImage source={{uri:g.brandedProductSnapshot.logoUrl}} style={{width:48,height:48}} resizeMode="contain"/>}<Text style={{color:g.brandedProductSnapshot.accentColor,fontWeight:'700'}}>{g.brandedProductSnapshot.title}</Text><Text style={{color:g.brandedProductSnapshot.accentColor}}>Original terms: {g.brandedProductSnapshot.terms}</Text></View>}{g.scope==="multi_store"&&<View style={{gap:4}}><Text style={label}>Selected stores</Text>{g.merchantRestrictions?.length?g.merchantRestrictions.map(({merchant})=><Text key={merchant.id} style={muted}>{merchant.displayName}{merchant.status!=="verified"?" · Currently unavailable":""}</Text>):<Text style={muted}>Store restrictions unavailable</Text>}</View>}<Pressable disabled={busy} accessibilityRole="button" accessibilityState={{disabled:busy}} onPress={()=>void claim(g.id)}><Text style={{color:C.primary,fontWeight:'700'}}>Claim gift</Text></Pressable></View>):<Text style={muted}>No unclaimed gifts found.</Text>}</>}</View>{chip('Redeem a code',false,()=>setTab('redeem'))}</View>}
      {tab==='redeem'&&<View style={panel}><Text style={[styles.heading,{color:C.text}]}>Redeem a gift card or voucher</Text><Text style={label}>Your code</Text><TextInput accessibilityLabel="Voucher code" autoCapitalize="characters" autoCorrect={false} maxLength={128} value={code} onChangeText={setCode} style={field}/><Text style={muted}>Enter the code exactly as supplied. Gift cards and promotional vouchers may have different eligibility rules.</Text><Pressable accessibilityRole="button" disabled={!authenticated||busy||code.trim().length<16||code.trim().length>128} onPress={()=>void claim()} style={[styles.action,{backgroundColor:authenticated&&!busy&&code.trim().length>=16?C.primary:C.surface}]}><Text style={label}>{busy?'Checking…':'Claim gift card'}</Text></Pressable><Text style={muted}>{authenticated?'Promotional voucher checkout is not yet available.':'Sign in with your central Tick3t account to claim gifts.'}</Text><VoucherPreview/></View>}
      {notifyFeedback&&notifyFeedback.owner===user?.id&&<Text accessibilityLiveRegion="polite" style={muted}>{notifyFeedback.text}</Text>}
      {feedback&&feedback.userId===user?.id&&<Text accessibilityLiveRegion="polite" style={muted}>{feedback.text}</Text>}
      <Text style={muted}>Gift balances and redemption must be verified by Tick3t.</Text>
    </ScrollView></KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({content:{padding:20,gap:16,paddingBottom:40},title:{fontSize:34,fontWeight:'900',letterSpacing:-1},heading:{fontSize:21,fontWeight:'800'},row:{flexDirection:'row',flexWrap:'wrap',gap:8},chip:{borderWidth:1,borderRadius:12,paddingHorizontal:13,paddingVertical:12},preview:{borderRadius:24,padding:24,minHeight:210,justifyContent:'space-between',gap:30},panel:{borderWidth:1,borderRadius:20,padding:18,gap:12},field:{borderWidth:1,borderRadius:12,padding:12,minHeight:48,fontSize:16},action:{padding:16,borderRadius:12,alignItems:'center'}});
