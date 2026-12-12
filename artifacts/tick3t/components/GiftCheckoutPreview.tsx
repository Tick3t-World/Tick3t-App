import { TICK3T_API_URL } from '@/constants/api';
import React,{useState} from 'react';
import {View,Text,TextInput,Pressable} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';
const api=<T,>(path:string,body?:object)=>customFetch<T>(TICK3T_API_URL + '/gifts'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
export default function GiftCheckoutPreview({eventId,ticketTierId,quantity}:{eventId:string;ticketTierId:string;quantity:number}){
 const {user}=useAuth();const {colors:C}=useTheme();
 const enabled=!!user&&!user.id.startsWith('user-');
 const [open,setOpen]=useState(false),[giftId,setGiftId]=useState(''),[voucherCode,setVoucherCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [result,setResult]=useState<{key:string;currency:string;subtotalMinor:number;discountMinor:number;giftAppliedMinor:number;remainingDueMinor:number}|null>(null);
 const key=JSON.stringify([user?.id,eventId,ticketTierId,quantity,giftId,voucherCode]);
 const wallet=useQuery({queryKey:['checkout-gifts',user?.id],queryFn:()=>api<{received:{id:string;design:string;currency:string;balanceMinor:number;revokedAt?:string;expiresAt?:string}[]}>('/wallet'),enabled:enabled&&open,retry:false,gcTime:0});
 const label={color:C.text,fontWeight:'700' as const},muted={color:C.textSecondary};
 const button=(title:string,action:()=>void,disabled=false,selected=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={action} style={{padding:12,borderWidth:1,borderColor:selected?C.primary:C.border,borderRadius:12,opacity:disabled?0.5:1}}><Text style={label}>{title}</Text></Pressable>;
 async function preview(){if(!enabled||busy||(!giftId&&voucherCode.trim().length<4))return;setBusy(true);setResult(null);setError('');try{const data=await api<Omit<NonNullable<typeof result>,'key'>>('/checkout/preview',{eventId,ticketTierId,quantity,...(giftId?{giftId}:{}),...(voucherCode.trim()?{voucherCode:voucherCode.trim()}:{})});setResult({...data,key});}catch{setError(key);}finally{setBusy(false);}}
 if(!enabled)return null;
 return <View style={{gap:10,padding:14,borderWidth:1,borderColor:C.border,borderRadius:16,backgroundColor:C.card}}>
 {button('Gift cards & vouchers · Preview',()=>setOpen(!open))}
 {open&&<>
 <Text style={label}>Gift card</Text>{button('No gift card',()=>setGiftId(''),false,!giftId)}
 {wallet.isPending?<Text style={muted}>Loading gift cards…</Text>:wallet.isError?button('Retry wallet',()=>void wallet.refetch()):wallet.data?.received.filter(g=>g.balanceMinor>0&&!g.revokedAt&&(!g.expiresAt||new Date(g.expiresAt)>new Date())).map(g=><View key={g.id}>{button(g.design+' · '+g.currency+' '+(g.balanceMinor/100).toFixed(2),()=>setGiftId(g.id),false,giftId===g.id)}</View>)}
 <Text style={label}>Promotional voucher</Text><TextInput accessibilityLabel="Promotional voucher code" value={voucherCode} onChangeText={setVoucherCode} autoCapitalize="none" autoCorrect={false} maxLength={128} style={{borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text}}/>
 {button(busy?'Checking…':'Preview savings',()=>void preview(),busy||(!giftId&&voucherCode.trim().length<4))}
 {error===key&&<Text accessibilityLiveRegion="polite" style={muted}>Could not validate this selection.</Text>}
 {result?.key===key&&<View accessibilityLiveRegion="polite" style={{gap:8}}>{[['Subtotal',result.subtotalMinor],['Voucher discount',result.discountMinor],['Gift card applied',result.giftAppliedMinor],['Remaining payable',result.remainingDueMinor]].map(([name,value])=><View key={name} style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={label}>{name}</Text><Text style={label}>{result.currency} {(Number(value)/100).toFixed(2)}</Text></View>)}</View>}
 <Text style={muted}>Preview only. Savings are not applied to the existing purchase button. No funds or vouchers are consumed.</Text>
 </>}</View>;
}
