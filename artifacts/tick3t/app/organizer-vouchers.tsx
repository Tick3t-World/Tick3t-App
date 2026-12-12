import { TICK3T_API_URL } from '@/constants/api';
import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,ScrollView,Share,Alert} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';

const api=<T,>(path:string,body?:object)=>customFetch<T>(TICK3T_API_URL+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
function localDate(value:string):Date|null {
 const m=/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value);
 if(!m)return null;
 const [,y,mo,d,h,mi]=m;const date=new Date(Number(y),Number(mo)-1,Number(d),Number(h),Number(mi));
 return date.getFullYear()===Number(y)&&date.getMonth()===Number(mo)-1&&date.getDate()===Number(d)&&date.getHours()===Number(h)&&date.getMinutes()===Number(mi)?date:null;
}
function formatLocal(date:Date){const pad=(n:number)=>String(n).padStart(2,'0');return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+' '+pad(date.getHours())+':'+pad(date.getMinutes());}
type Voucher={id:string;eventId:string;currency:string;fixedMinor:number|null;percentageBps:number|null;startsAt:string;expiresAt:string;maxUses:number;uses:number;disabledAt:string|null};
export default function OrganizerVouchers(){
 const {colors:C}=useTheme();const {user}=useAuth();const router=useRouter();
 const enabled=!!user&&!user.id.startsWith('user-');
 const [event,setEvent]=useState(''),[currency,setCurrency]=useState(''),[type,setType]=useState('percentage'),[value,setValue]=useState('20'),[start,setStart]=useState(''),[end,setEnd]=useState(''),[limit,setLimit]=useState('100'),[busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{owner:string;text:string;code?:string}|null>(null);
 const list=useQuery({queryKey:['organizer-vouchers',user?.id],queryFn:()=>api<{vouchers:Voucher[]}>('/organizers/me/vouchers'),enabled,retry:false,gcTime:0});
 const catalogue=useQuery({queryKey:['organizer-voucher-events',user?.id],queryFn:()=>api<{events:{id:string;title:string;organizer:{id:string}}[]}>('/gifts/catalogue'),enabled:enabled&&list.isSuccess,retry:false,gcTime:0});
 const events=catalogue.data?.events.filter(e=>e.organizer.id===user?.id)??[];
 const tiers=useQuery({queryKey:['organizer-voucher-tiers',user?.id,event],queryFn:()=>api<{tiers:{currency:string}[]}>('/gifts/catalogue/'+encodeURIComponent(event)+'/tiers'),enabled:enabled&&list.isSuccess&&!!event,retry:false,gcTime:0});
 const currencies=[...new Set(tiers.data?.tiers.map(t=>t.currency)??[])];
 const minor=Math.round(Number(value)*100);
 const startDate=localDate(start),endDate=localDate(end);
 const valid=list.isSuccess&&events.some(e=>e.id===event)&&currencies.includes(currency)&&/^\d+(\.\d{1,2})?$/.test(value)&&minor>0&&minor<=(type==='percentage'?10000:100000000)&&Number.isInteger(Number(limit))&&Number(limit)>=1&&Number(limit)<=10000&&!!startDate&&!!endDate&&endDate>startDate&&endDate>new Date();
 const label={color:C.text,fontWeight:'700' as const},muted={color:C.textSecondary};
 const field=(name:string,val:string,set:(v:string)=>void)=><View style={{gap:6}}><Text style={label}>{name}</Text><TextInput accessibilityLabel={name} value={val} onChangeText={set} autoCapitalize="none" autoCorrect={false} style={{borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text}}/></View>;
 const button=(name:string,action:()=>void,disabled=false,selected=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={action} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:selected?C.primary:C.border,opacity:disabled?.5:1}}><Text style={label}>{name}</Text></Pressable>;
 async function create(){if(!valid||busy||!user)return;setBusy(true);setFeedback(null);try{const r=await api<{code:string}>('/organizers/me/vouchers',{eventId:event,currency,...(type==='percentage'?{percentageBps:minor}:{fixedMinor:minor}),startsAt:startDate!.toISOString(),expiresAt:endDate!.toISOString(),maxUses:Number(limit)});setFeedback({owner:user.id,text:'Voucher created. Save this code now.',code:r.code});await list.refetch();}catch{setFeedback({owner:user.id,text:'Could not create voucher. Check settings and retry.'});}finally{setBusy(false);}}
 async function disable(id:string){if(busy||!user)return;setBusy(true);try{await api('/organizers/me/vouchers/'+encodeURIComponent(id)+'/disable',{});setFeedback({owner:user.id,text:'Voucher disabled.'});await list.refetch();}catch{setFeedback({owner:user.id,text:'Could not disable voucher.'});}finally{setBusy(false);}}
 return <SafeAreaView style={{flex:1,backgroundColor:C.background}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:12}}>
 {button('Back',()=>router.canGoBack()?router.back():router.replace('/(tabs)'))}<Text style={[label,{fontSize:28}]}>Organizer vouchers</Text>
 {!enabled?<Text style={muted}>Sign in with your central organizer account.</Text>:list.isPending?<Text style={muted}>Checking organizer access…</Text>:list.isError?<>{<Text style={muted}>Organizer access or voucher service unavailable.</Text>}{button('Retry',()=>void list.refetch())}</>:<>
 <Text style={[label,{fontSize:20}]}>Create a voucher</Text>
 <Text style={label}>Your event</Text>{catalogue.isPending?<Text style={muted}>Loading events…</Text>:catalogue.isError?button('Retry events',()=>void catalogue.refetch()):events.length?events.map(e=><View key={e.id}>{button(e.title,()=>{setEvent(e.id);setCurrency('');},false,event===e.id)}</View>):<Text style={muted}>No upcoming events found.</Text>}
 <Text style={label}>Currency</Text>{event&&tiers.isError&&button('Retry currencies',()=>void tiers.refetch())}{currencies.map(c=><View key={c}>{button(c,()=>setCurrency(c),false,currency===c)}</View>)}
 <View style={{flexDirection:'row',gap:8}}>{button('Percentage',()=>setType('percentage'),false,type==='percentage')}{button('Fixed amount',()=>setType('fixed'),false,type==='fixed')}</View>
 {field(type==='percentage'?'Discount (%)':'Discount amount',value,setValue)}
 {field('Starts (local: YYYY-MM-DD HH:mm)',start,setStart)}{button('Start now',()=>setStart(formatLocal(new Date())))}{field('Expires (local: YYYY-MM-DD HH:mm)',end,setEnd)}{button('Expires in 24 hours',()=>setEnd(formatLocal(new Date(Date.now()+86400000))))}<Text style={muted}>Dates use your device time zone. Expiration must be before the event starts.</Text>{field('Maximum uses',limit,setLimit)}
 {button(busy?'Working…':'Generate voucher',()=>void create(),!valid||busy)}
 {feedback?.owner===user?.id&&<View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={muted}>{feedback?.text}</Text>{!!feedback?.code&&<><Text selectable style={label}>{feedback.code}</Text>{button('Share code',()=>{void Share.share({message:feedback.code!}).catch(()=>{});})}</>}</View>}
 <Text style={[label,{fontSize:20}]}>Your vouchers</Text>{list.data?.vouchers.length?list.data.vouchers.map(v=><View key={v.id} style={{padding:14,borderWidth:1,borderColor:C.border,borderRadius:16,gap:8}}><Text style={label}>{v.percentageBps!==null?v.percentageBps/100+'%':v.currency+' '+((v.fixedMinor??0)/100).toFixed(2)} discount</Text><Text style={muted}>{v.uses}/{v.maxUses} used · {v.disabledAt?'Disabled':new Date(v.expiresAt)<=new Date()?'Expired':v.uses>=v.maxUses?'Exhausted':new Date(v.startsAt)>new Date()?'Scheduled':'Active'}</Text>{!v.disabledAt&&button('Disable',()=>Alert.alert('Disable voucher?','This prevents new uses.',[{text:'Cancel',style:'cancel'},{text:'Disable',style:'destructive',onPress:()=>void disable(v.id)}]),busy)}</View>):<Text style={muted}>No vouchers created.</Text>}
 </>}
 </ScrollView></SafeAreaView>;
}
