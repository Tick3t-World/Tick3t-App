import { TICK3T_API_URL } from '@/constants/api';
import React,{useState} from 'react';
import {View,Text,TextInput,Pressable} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useTheme} from '@/context/ThemeContext';
import {useAuth} from '@/context/AuthContext';
const api=<T,>(path:string,body?:object)=>customFetch<T>(TICK3T_API_URL + '/gifts'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
export default function VoucherPreview(){
 const {colors:C}=useTheme();
 const {user}=useAuth();
 const enabled=!!user&&!user.id.startsWith('user-');
 const [event,setEvent]=useState('');
 const [tier,setTier]=useState('');
 const [quantity,setQuantity]=useState('1');
 const [code,setCode]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [result,setResult]=useState<{key:string;currency:string;subtotalMinor:number;discountMinor:number;totalMinor:number}|null>(null);
 const key=JSON.stringify([user?.id,event,tier,quantity,code]);
 const events=useQuery({queryKey:['voucher-events',user?.id],queryFn:()=>api<{events:{id:string;title:string}[]}>('/catalogue'),enabled,retry:false,gcTime:0});
 const tiers=useQuery({queryKey:['voucher-tiers',user?.id,event],queryFn:()=>api<{tiers:{id:string;name:string;maxQuantity:number;currency:string;priceMinor:number}[]}>('/catalogue/'+encodeURIComponent(event)+'/tiers'),enabled:enabled&&!!event,retry:false,gcTime:0});
 const selected=tiers.data?.tiers.find(t=>t.id===tier);
 const valid=!!selected&&Number.isInteger(Number(quantity))&&Number(quantity)>=1&&Number(quantity)<=selected.maxQuantity&&code.trim().length>=4;
 const field={borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text,backgroundColor:C.background};
 const label={color:C.text,fontWeight:'700' as const};
 const muted={color:C.textSecondary};
 const option=(id:string,title:string,active:boolean,onPress:()=>void)=><Pressable key={id} accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:active?C.primary:C.border}}><Text style={label}>{title}</Text></Pressable>;
 async function preview(){
  if(!enabled||!valid||busy)return;
  setBusy(true);setResult(null);setError('');
  try{const data=await api<{currency:string;subtotalMinor:number;discountMinor:number;totalMinor:number}>('/vouchers/preview',{code:code.trim(),eventId:event,ticketTierId:tier,quantity:Number(quantity)});setResult({...data,key});}
  catch{setError(key);}finally{setBusy(false);}
 }
 if(!enabled)return <Text style={muted}>Sign in with your central Tick3t account to check a promotional voucher.</Text>;
 return <View style={{gap:12,padding:16,borderWidth:1,borderColor:C.border,borderRadius:18,backgroundColor:C.card}}>
 <Text style={[label,{fontSize:20}]}>Check a promotional voucher</Text>
 <Text style={label}>Voucher code</Text><TextInput accessibilityLabel="Promotional voucher code" value={code} onChangeText={setCode} maxLength={128} autoCorrect={false} autoCapitalize="none" style={field}/>
 <Text style={label}>Event</Text>
 {events.isPending?<Text style={muted}>Loading events…</Text>:events.isError?option('retry','Retry events',false,()=>void events.refetch()):events.data?.events.length?events.data.events.map(e=>option(e.id,e.title,event===e.id,()=>{setEvent(e.id);setTier('');setQuantity('1');})): <Text style={muted}>No upcoming events found.</Text>}
 {!!event&&<><Text style={label}>Ticket category</Text>{tiers.isPending?<Text style={muted}>Loading categories…</Text>:tiers.isError?option('retry-tier','Retry categories',false,()=>void tiers.refetch()):tiers.data?.tiers.length?tiers.data.tiers.map(t=>option(t.id,t.name+' · '+t.currency+' '+(t.priceMinor/100).toFixed(2),tier===t.id,()=>{setTier(t.id);setQuantity('1');})): <Text style={muted}>No available categories.</Text>}</>}
 <Text style={label}>Quantity</Text><TextInput accessibilityLabel="Ticket quantity" keyboardType="number-pad" value={quantity} onChangeText={setQuantity} style={field}/>
 <Pressable accessibilityRole="button" accessibilityState={{disabled:!valid||busy}} disabled={!valid||busy} onPress={()=>void preview()} style={{padding:14,borderRadius:12,backgroundColor:valid&&!busy?C.primary:C.surface}}><Text style={{color:valid&&!busy?'#fff':C.textSecondary,fontWeight:'700',textAlign:'center'}}>{busy?'Checking…':'Check voucher'}</Text></Pressable>
 {error===key&&<Text accessibilityLiveRegion="polite" style={muted}>Voucher could not be validated for this selection.</Text>}
 {result?.key===key&&<View accessibilityLiveRegion="polite" style={{gap:8}}>{[['Subtotal',result.subtotalMinor],['Discount',result.discountMinor],['Adjusted total',result.totalMinor]].map(([name,value])=><View key={name} style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={label}>{name}</Text><Text style={label}>{result.currency} {(Number(value)/100).toFixed(2)}</Text></View>)}</View>}
 <Text style={muted}>Preview only. No voucher is consumed and no payment is taken.</Text>
 </View>;
}
