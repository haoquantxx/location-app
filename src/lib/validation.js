function coordinate(input) {
  const latitude=Number(input?.latitude),longitude=Number(input?.longitude);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180) throw Object.assign(new Error('Enter latitude from −90 to 90 and longitude from −180 to 180.'),{status:400});
  return {latitude,longitude};
}
function text(value,label,max=120) {
  const result=String(value??'').trim();
  if(!result||result.length>max) throw Object.assign(new Error(`${label} is required (maximum ${max} characters).`),{status:400});
  return result;
}
module.exports={coordinate,text};
