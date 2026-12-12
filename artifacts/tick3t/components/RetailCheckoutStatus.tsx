import { TICK3T_API_URL } from '@/constants/api';
import React from 'react';
import {View,Text,Pressable} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useTheme} from '@/context/ThemeContext';
type Status={status:string;fulfillmentStatus:string;amountMinor:number;currency:string};
export default function RetailCheckoutStatus({paymentId,userId}:{paymentId:string;userId:string}){
 const {colors:C}=useTheme();
 const q=useQuery({queryKey:['retail-checkout-status',userId,paymentId],queryFn:()=>customFetch<Status>(TICK3T_API_URL + '/gifts/retail-checkout/'+encodeURIComponent(paymentId)+'/status',{responseType:'json'}),retry:false,gcTime:0});
 return <View><Pressable accessibilityRole="button" disabled={q.isFetching} onPress={()=>void q.refetch()}><Text style={{color:C.primary}}>Refresh order status</Text></Pressable>{q.isError?<Text style={{color:C.text}}>Status unavailable.</Text>:q.data&&<Text accessibilityLiveRegion="polite" style={{color:C.text}}>{q.data.currency} {(q.data.amountMinor/100).toFixed(2)} · {q.data.status} · {q.data.fulfillmentStatus.replace(/_/g,' ')}</Text>}</View>;
}