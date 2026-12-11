import VoucherPresentation from './VoucherPresentation';
import React,{useState} from 'react';
import {View,Text,Pressable,Image} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';
type Voucher={id:string;kind:string;redeemedAt:string|null;productSnapshot:{title:string;terms:string;brandColor:string;accentColor:string;logoUrl:string|null;backgroundUrl:string|null}};
type Wallet={owned:Voucher[];unclaimed:Voucher[];redemptionAvailable:boolean};

const base='https://api.tick3t.club/gifts/retail-vouchers';
export default function RetailVoucherWallet(){const {user}=useAuth();return user&&!user.id.startsWith('user-')?<WalletView key={user.id} userId={user.id}/>:null;}
function WalletView({userId}:{userId:string}){
 const {colors:C}=useTheme();const [busy,B]=useState(false),[notice,N]=useState('');
 const q=useQuery({queryKey:['retail-voucher-wallet',userId],queryFn:()=>customFetch<Wallet>(base+'/wallet',{responseType:'json'}),retry:false,gcTime:0});
 async function claim(id:string){if(busy)return;B(true);N('');try{await customFetch(base+'/received/'+encodeURIComponent(id)+'/claim',{method:'POST',responseType:'json',body:JSON.stringify({})});N('Voucher claimed.');}catch{N('Claim could not be confirmed.');}finally{await q.refetch();B(false);}}
 const button=(title:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} style={{padding:12,borderWidth:1,borderColor:C.border,borderRadius:10,opacity:disabled?0.5:1}} onPress={action}><Text style={{color:C.text}}>{title}</Text></Pressable>;
 return <View style={{gap:12}}><Text style={{color:C.text,fontSize:20,fontWeight:'700'}}>Retail vouchers</Text>{button('Refresh vouchers',()=>void q.refetch(),q.isFetching)}{q.isPending?<Text style={{color:C.text}}>Loading vouchers…</Text>:q.isError?<Text style={{color:C.text}}>Unable to load vouchers.</Text>:q.data&&(['unclaimed','owned'] as const).map(group=><View key={group} style={{gap:8}}><Text style={{color:C.text,fontWeight:'700'}}>{group}</Text>{!q.data[group].length&&<Text style={{color:C.textSecondary}}>No vouchers.</Text>}{q.data[group].map(v=><View key={v.id} style={{padding:12,borderWidth:1,borderColor:C.border,borderRadius:12,gap:8}}><View style={{padding:16,overflow:'hidden',backgroundColor:v.productSnapshot.brandColor,borderRadius:8}}>{v.productSnapshot.backgroundUrl&&<Image source={{uri:v.productSnapshot.backgroundUrl}} style={{position:'absolute',width:'100%',height:'100%',opacity:0.2}} resizeMode="cover"/>}{v.productSnapshot.logoUrl&&<Image source={{uri:v.productSnapshot.logoUrl}} style={{width:48,height:48}} resizeMode="contain"/>}<Text style={{color:v.productSnapshot.accentColor,fontWeight:'700'}}>{v.productSnapshot.title}</Text></View><Text style={{color:C.text}}>{v.kind.replace(/_/g,' ')} · {v.redeemedAt?'Redeemed':group==='owned'?'Owned':'Unclaimed'}</Text><Text style={{color:C.textSecondary}}>Original terms: {v.productSnapshot.terms}</Text>{group==='unclaimed'?button('Claim voucher',()=>void claim(v.id),busy):(v.redeemedAt?<Text style={{color:C.textSecondary}}>Already redeemed</Text>:<VoucherPresentation voucherId={v.id}/>)}</View>)}</View>)}{!!notice&&<Text accessibilityLiveRegion="polite" style={{color:C.text}}>{notice}</Text>}</View>;
}