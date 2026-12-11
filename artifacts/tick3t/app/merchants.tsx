import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,ScrollView,KeyboardAvoidingView,Platform} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';

type Membership={role:string;merchant:{id:string;displayName:string;country:string;status:string}};
const api=<T,>(path:string,body?:object)=>customFetch<T>('https://api.tick3t.club/merchants'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
function Branches({merchantId,role,userId}:{merchantId:string;role:string;userId:string}){
 const {colors:C}=useTheme();
 const [name,setName]=useState(''),[address,setAddress]=useState(''),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState('');
 const endpoint='/'+encodeURIComponent(merchantId)+'/branches';
 const branches=useQuery({queryKey:['merchant-branches',userId,merchantId],queryFn:()=>api<{branches:{id:string;name:string;address:string;active:boolean}[]}>(endpoint),enabled:role==='owner'||role==='manager',retry:false,gcTime:0});
 const field={borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text,minHeight:48};
 async function create(){if(busy||role!=='owner'||name.trim().length<2||address.trim().length<5)return;setBusy(true);setFeedback('');try{await api(endpoint,{name:name.trim(),address:address.trim()});setName('');setAddress('');setFeedback('Branch registered.');await branches.refetch();}catch{setFeedback('Could not register branch.');}finally{setBusy(false);}}
 if(role!=='owner'&&role!=='manager')return null;
 return <View style={{gap:12,borderTopWidth:1,borderColor:C.border,paddingTop:12}}><Text style={{color:C.text,fontWeight:'700'}}>Store branches</Text>
 {branches.isPending?<Text style={{color:C.textSecondary}}>Loading branches…</Text>:branches.isError?<Pressable accessibilityRole="button" onPress={()=>void branches.refetch()}><Text style={{color:C.primary}}>Retry branches</Text></Pressable>:branches.data?.branches.length?branches.data.branches.map(b=><View key={b.id} style={{gap:4,padding:12,borderWidth:1,borderColor:C.border,borderRadius:12}}><Text style={{color:C.text,fontWeight:'700'}}>{b.name}</Text><Text style={{color:C.textSecondary}}>{b.address}</Text><Text style={{color:C.textSecondary}}>{b.active?'Active':'Inactive'}</Text></View>):<Text style={{color:C.textSecondary}}>No assigned branches.</Text>}
 {role==='owner'&&<><TextInput accessibilityLabel="Branch name" placeholder="Branch name" placeholderTextColor={C.textSecondary} style={field} value={name} maxLength={100} onChangeText={setName}/><TextInput accessibilityLabel="Branch address" placeholder="Branch address" placeholderTextColor={C.textSecondary} style={field} value={address} maxLength={500} onChangeText={setAddress}/><Pressable accessibilityRole="button" accessibilityState={{disabled:busy||name.trim().length<2||address.trim().length<5}} disabled={busy||name.trim().length<2||address.trim().length<5} onPress={()=>void create()} style={{padding:14,borderWidth:1,borderColor:C.border,borderRadius:12,opacity:busy||name.trim().length<2||address.trim().length<5?0.5:1}}><Text style={{color:C.text,fontWeight:'700'}}>{busy?'Saving…':'Add branch'}</Text></Pressable></>}
 {!!feedback&&<Text accessibilityLiveRegion="polite" style={{color:C.textSecondary}}>{feedback}</Text>}</View>;
}
export default function Merchants(){
 const {user,isLoading}=useAuth();const {colors:C}=useTheme();const router=useRouter();
 const authenticated=!!user&&!user.id.startsWith('user-');
 const [legalName,setLegalName]=useState(''),[displayName,setDisplayName]=useState(''),[country,setCountry]=useState('ZW'),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState<{owner:string;text:string}|null>(null);
 const memberships=useQuery({queryKey:['merchant-memberships',user?.id],queryFn:()=>api<{memberships:Membership[]}>('/me'),enabled:authenticated,retry:false,gcTime:0});
 const valid=legalName.trim().length>=2&&displayName.trim().length>=2&&/^[A-Z]{2}$/.test(country);
 const label={color:C.text,fontWeight:'700' as const};const muted={color:C.textSecondary};const panel={borderWidth:1,borderColor:C.border,borderRadius:20,padding:18,gap:12};const field={borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text,minHeight:48};
 const button=(title:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{padding:14,borderRadius:12,borderWidth:1,borderColor:C.border,opacity:disabled?0.5:1}}><Text style={label}>{title}</Text></Pressable>;
 async function register(){if(!user||!authenticated||!valid||busy)return;setBusy(true);setFeedback(null);try{await api('/',{legalName:legalName.trim(),displayName:displayName.trim(),country});setFeedback({owner:user.id,text:'Registration submitted for verification.'});await memberships.refetch();}catch{setFeedback({owner:user.id,text:'Registration failed. Check your details and verified email.'});}finally{setBusy(false);}}
 return <SafeAreaView style={{flex:1,backgroundColor:C.background}}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:16,paddingBottom:40}}>
 {button('Back',()=>router.back())}<Text style={muted}>Tick3t for businesses</Text><Text style={{color:C.text,fontSize:32,fontWeight:'900'}}>Your merchant workspace</Text><Text style={muted}>Manage your business and prepare to offer branded gifts.</Text>
 {isLoading?<Text style={muted}>Checking session…</Text>:!authenticated?<Text style={muted}>Sign in with your central Tick3t account to manage a business.</Text>:<>
 {memberships.isPending?<Text style={muted}>Loading businesses…</Text>:memberships.isError?button('Retry businesses',()=>void memberships.refetch()):memberships.data?.memberships.map(({merchant,role})=><View key={merchant.id} style={panel}><Text style={label}>{merchant.displayName}</Text><Text style={muted}>{role} · {merchant.status}</Text><Text style={muted}>{merchant.status==='verified'?'Verified. Commercial activation is separate.':merchant.status==='pending'?'Awaiting verification.':'Business operations restricted.'}</Text>{merchant.status!=='suspended'&&user&&<Branches key={user.id+merchant.id} merchantId={merchant.id} role={role} userId={user.id}/>}</View>)}
 <View style={panel}><Text style={{...label,fontSize:21}}>Register a business</Text><Text style={label}>Legal business name</Text><TextInput accessibilityLabel="Legal business name" style={field} value={legalName} maxLength={200} onChangeText={setLegalName}/><Text style={label}>Trading name</Text><TextInput accessibilityLabel="Trading name" style={field} value={displayName} maxLength={100} onChangeText={setDisplayName}/><Text style={label}>Country code (ISO 2 letters)</Text><TextInput accessibilityLabel="Country code" style={field} value={country} maxLength={2} autoCapitalize="characters" onChangeText={v=>setCountry(v.toUpperCase())}/>{button(busy?'Submitting…':'Submit registration',()=>void register(),busy||!valid)}<Text style={muted}>A verified email is required. Approval does not enable payments.</Text>{feedback?.owner===user?.id&&<Text accessibilityLiveRegion="polite" style={muted}>{feedback?.text}</Text>}</View></>}
 </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
