package com.lostf1sh.pixelplayeross

import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import kotlin.math.*

class ReceiverUpsamplerTest {
 @Test fun `interpolation preserves tone pitch level and channel separation`() {
  for(factor in listOf(2,3,4)) {
   val core=ReceiverSincInterpolator(factor,2)
   val left=ArrayList<Double>();val right=ArrayList<Double>();var channel=0
   repeat(4410){i->core.push(doubleArrayOf(.2*sin(2*PI*1000*i/44100),0.0)){sample->if(channel++%2==0)left.add(sample)else right.add(sample)}}
   assertEquals(4410*factor,left.size);assertTrue(right.all{it==0.0})
   val settled=left.drop(128*factor)
   val rms=sqrt(settled.sumOf{it*it}/settled.size)
   assertEquals(.2/sqrt(2.0),rms,.003)
   val crossings=settled.zipWithNext().count{(a,b)->a<=0&&b>0}
   val frequency=crossings.toDouble()*44100*factor/settled.size
   assertEquals(1000.0,frequency,15.0)
   assertTrue(left.all{it.isFinite()&&abs(it)<.25})
  }
 }
}
