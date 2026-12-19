// Monday is segment 1; Sunday is segment 7. Uses the device's local date.
function updateWeekdayIndicator(date=new Date()) {
    const strip=document.querySelector('.channel .segments');
    if(!strip)return;
    const weekday=(date.getDay()+6)%7+1;
    if(strip.children.length!==7){
        strip.replaceChildren(...Array.from({length:7},()=>document.createElement('i')));
    }
    [...strip.children].forEach((cell,index)=>{
        cell.classList.toggle('on',index<weekday-1);
        cell.classList.toggle('orange',index===weekday-1);
    });
    const label=`星期${['一','二','三','四','五','六','日'][weekday-1]}，亮 ${weekday} 格`;
    strip.setAttribute('role','img');strip.setAttribute('aria-label',label);strip.title=label;
}
updateWeekdayIndicator();
setInterval(updateWeekdayIndicator,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateWeekdayIndicator()});
