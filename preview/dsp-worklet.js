class NoiseGate extends AudioWorkletProcessor {
  constructor(){super();this.enabled=false;this.envelope=[];this.gains=[];this.port.onmessage=event=>{this.enabled=!!event.data.enabled};}
  process(inputs,outputs){
    const input=inputs[0],output=outputs[0];
    for(let channel=0;channel<output.length;channel++){
      const source=input[channel]||input[0];if(!source){output[channel].fill(0);continue}
      let envelope=this.envelope[channel]||0,gain=this.gains[channel]??1;
      for(let i=0;i<source.length;i++){
        const amplitude=Math.abs(source[i]);envelope+= (amplitude-envelope)*(amplitude>envelope?.05:.0005);
        const target=this.enabled?Math.max(.12,Math.min(1,(envelope-.00035)/.0014)):1;
        gain+=(target-gain)*(target>gain?.035:.001);
        output[channel][i]=source[i]*gain;
      }
      this.envelope[channel]=envelope;this.gains[channel]=gain;
    }
    return true;
  }
}
registerProcessor('bt-noise-gate',NoiseGate);
