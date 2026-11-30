if (isValidGSTNo(gstin.Text))
{
    try
    {
        var model = await API.GetGstProfileAsync(gstin.Text) ?? new GSTVerifiction();
        if (model?.data != null)
        {
            var addr = model.data.place_of_business_principal?.address;
            accountname.Text = model.data.legal_name ?? "N/A";
            if (addr != null)
            {
                // Fill each field only when the API returned a value;
                // otherwise fall back to "N/A" so nothing stays blank unexpectedly
                address.Text  = addr.building_name ?? addr.street ?? "N/A";
                street.Text   = addr.street ?? "N/A";
                city.Text     = addr.city ?? "N/A";
                state.Text    = addr.state ?? "N/A";
                pincode.Text  = addr.pincode ?? addr.pin_code ?? "N/A";
                country.Text  = addr.country ?? "India";
            }
            else
            {
                // Address not returned by the API — keep defaults visible
                address.Text  = "N/A";
                street.Text   = "N/A";
                city.Text     = "N/A";
                state.Text    = "N/A";
                pincode.Text  = "N/A";
                country.Text  = "India";
            }
        }
    }
    catch (Exception ex)
    {
        // log or surface the error as needed
    }
}
