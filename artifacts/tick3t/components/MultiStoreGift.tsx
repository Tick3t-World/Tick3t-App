import React,{useState} from 'react';
import {View,Text,TextInput,Pressable} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useTheme} from '@/context/ThemeContext';
import {useAuth} from '@/context/AuthContext';
type Merchant={id:string;displayName:string;country:string};
const api=<T,>(path:string,body?:object)=>customFetch<T>('https://api.tick3t.club/gifts'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
export default function MultiStoreGift(){
 const {user}=useAuth();const {colors:C}=useTheme();
 return user&&!user.id.startsWith('user-')?<GiftForm key={user.id} userId={user.id}/>:<Text style={{color:C.textSecondary}}>Sign in with your central Tick3t account to create a multi-store gift.</Text>;
}
function GiftForm({userId}:{userId:string}){
 const {colors:C}=useTheme();
 const [search,setSearch]=useState(''),[page,setPage]=useState(1),[selected,setSelected]=useState<Merchant[]>([]),[amount,setAmount]=useState('25'),[email,setEmail]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState<{key:string;text:string}|null>(null);
 const directory=useQuery({queryKey:['gift-merchants',userId,search,page],queryFn:()=>api<{merchants:Merchant[];hasMore:boolean}>('/retail-merchants?page='+page+'&search='+encodeURIComponent(search.trim())),retry:false,gcTime:0});
 const key=JSON.stringify([selected.map(m=>m.id),amount,email,message]);
 const valid=selected.length>0&&/^\d+(\.\d{1,2})?$/.test(amount)&&Number(amount)>=1&&Number(amount)<=1000&&/^\S+@\S+\.\S+$/.test(email.trim());
 const field={borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text,minHeight:48};
 const button=(title:string,action:()=>void,disabled=false,checked?:boolean)=><Pressable accessibilityRole={checked===undefined?'button':'checkbox'} accessibilityState={{disabled,checked}} disabled={disabled} onPress={action} style={{borderWidth:1,borderColor:checked?C.primary:C.border,borderRadius:12,padding:12,opacity:disabled?0.5:1}}><Text style={{color:checked?C.primary:C.text,fontWeight:'700'}}>{title}</Text></Pressable>;
 async function quote(){if(!valid||busy)return;setBusy(true);setResult(null);try{const q=await api<{giftValueMinor:number;merchants:Merchant[]}>('/multi-store/quote',{merchantIds:selected.map(m=>m.id),amountMinor:Math.round(Number(amount)*100),currency:'USD',recipientEmail:email.trim(),message});setResult({key,text:'Validated USD '+(q.giftValueMinor/100).toFixed(2)+' across '+q.merchants.length+' stores. Payments are not available.'});}catch{setResult({key,text:'Could not validate gift. Check selected stores and details.'});}finally{setBusy(false);}}
 return <View style={{gap:12}}><Text style={{color:C.text,fontSize:24,fontWeight:'800'}}>Create a multi-store gift</Text><View style={{backgroundColor:'#171717',borderRadius:20,padding:20,gap:12}}><Text style={{color:'#a3e635',fontWeight:'800'}}>Tick3t</Text><Text style={{color:'white'}}>Personalised multi-store gift</Text><Text style={{color:'white',fontSize:30,fontWeight:'800'}}>USD {(Number(amount)||0).toFixed(2)}</Text><Text style={{color:'white'}}>{selected.length} selected stores</Text><Text style={{color:'white'}}>{email||'For someone special'}</Text></View>
 <Text style={{color:C.text}}>Find participating stores</Text><TextInput accessibilityLabel="Find participating stores" style={field} maxLength={100} value={search} onChangeText={v=>{setSearch(v);setPage(1);}}/>
 {directory.isPending?<Text style={{color:C.textSecondary}}>Loading stores…</Text>:directory.isError?button('Retry stores',()=>void directory.refetch()):directory.data?.merchants.length?directory.data.merchants.map(m=><View key={m.id}>{button(m.displayName+' ('+m.country+')',()=>setSelected(old=>old.some(s=>s.id===m.id)?old.filter(s=>s.id!==m.id):old.length<20?[...old,m]:old),selected.length>=20&&!selected.some(s=>s.id===m.id),selected.some(s=>s.id===m.id))}</View>):<Text style={{color:C.textSecondary}}>No participating stores found.</Text>}
 <View style={{flexDirection:'row',gap:8}}>{button('Previous',()=>setPage(p=>p-1),page===1)}{button('Next',()=>setPage(p=>p+1),!directory.data?.hasMore)}</View><Text style={{color:C.text}}>Selected stores ({selected.length}/20)</Text>{selected.map(m=><View key={m.id}>{button('Remove '+m.displayName,()=>setSelected(old=>old.filter(s=>s.id!==m.id)))}</View>)}
 <Text style={{color:C.text}}>Gift amount (USD)</Text><TextInput accessibilityLabel="Gift amount (USD)" keyboardType="decimal-pad" style={field} value={amount} onChangeText={setAmount}/><Text style={{color:C.text}}>Recipient email</Text><TextInput accessibilityLabel="Recipient email" keyboardType="email-address" autoCapitalize="none" maxLength={254} style={field} value={email} onChangeText={setEmail}/><Text style={{color:C.text}}>Personal message</Text><TextInput accessibilityLabel="Personal message" multiline maxLength={240} style={field} value={message} onChangeText={setMessage}/>{button(busy?'Validating…':'Validate gift',()=>void quote(),!valid||busy)}{result?.key===key&&<Text accessibilityLiveRegion="polite" style={{color:C.textSecondary}}>{result.text}</Text>}{button('Pay securely',()=>{},true)}<Text style={{color:C.textSecondary}}>No payment will be taken. Retail redemption is not yet available.</Text></View>;
}
